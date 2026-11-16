// SPDX-License-Identifier: HAU
import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { query } from "../db.js";
import { isTokenStale, requireAuth, signToken } from "../middleware/auth.js";
import { isNonEmptyString } from "../middleware/validate.js";
import { logAudit } from "../services/audit.js";
import type { UserRole } from "../types.js";

export const authRouter = Router();

// Rate-limited login/register (Table 2: "rate-limited API endpoints")
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20 });

const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  contactNumber: z.string().max(20),
  email: z.string().email().max(100),
  password: z.string().min(8),
  agreedToPrivacyNotice: z.literal(true), // Sign Up checkbox in Figma
  confirmedAdult: z.literal(true), // manuscript: registration is 18+ only — TODO add to Sign Up UI
});

// POST /api/auth/register — citizens only. Staff accounts are created by the admin.
authRouter.post("/register", authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { fullName, contactNumber, email, password } = parsed.data;

  const hash = await bcrypt.hash(password, 10);
  try {
    const { rows } = await query<{ user_id: string }>(
      `INSERT INTO tbl_users (full_name, email, contact_number, password_hash, user_role)
       VALUES ($1, $2, $3, $4, 'citizen') RETURNING user_id`,
      [fullName, email.toLowerCase(), contactNumber, hash],
    );
    const user = { userId: rows[0].user_id, role: "citizen" as const };
    return res.status(201).json({ token: signToken(user), user });
  } catch (err: any) {
    if (err.code === "23505") return res.status(409).json({ error: "Email already registered" });
    throw err;
  }
});

// POST /api/auth/login — "Email or phone" + password (Login screen)
authRouter.post("/login", authLimiter, async (req, res) => {
  const { identifier, password } = req.body ?? {};
  // Dapat string pareho. Dati kapag number / array / object yung password (hal. { "password": 123 }),
  // nagta-throw yung bcrypt.compare at 500 ang labas imbes na 400.
  if (!isNonEmptyString(identifier) || !isNonEmptyString(password)) {
    return res.status(400).json({ error: "Missing credentials" });
  }

  const { rows } = await query<{
    user_id: string; password_hash: string; user_role: UserRole; account_status: string; full_name: string;
  }>(
    `SELECT user_id, password_hash, user_role, account_status, full_name
       FROM tbl_users WHERE lower(email) = lower($1) OR contact_number = $1 LIMIT 1`,
    [identifier],
  );
  const row = rows[0];
  if (!row || !(await bcrypt.compare(password, row.password_hash))) {
    return res.status(401).json({ error: "Incorrect email/phone or password" });
  }
  if (row.account_status !== "active") return res.status(403).json({ error: "Account is not active" });

  const user = { userId: row.user_id, role: row.user_role };
  await logAudit(row.user_id, "login", "user", row.user_id);
  return res.json({ token: signToken(user), user: { ...user, fullName: row.full_name } });
});

// POST /api/auth/refresh — design choice: stateless sliding session. A still-valid access token
// is exchanged for a fresh one (client should call this before expiry). Role and account status
// are re-read from the DB so suspensions/role changes take effect at the next refresh.
authRouter.post("/refresh", requireAuth, async (req, res) => {
  const { rows } = await query<{ user_role: UserRole; account_status: string; password_changed_at: Date | null }>(
    `SELECT user_role, account_status, password_changed_at FROM tbl_users WHERE user_id = $1`,
    [req.user!.userId],
  );
  if (!rows[0] || rows[0].account_status !== "active") return res.status(403).json({ error: "Account is not active" });
  // Na-check na ito ng requireAuth, pero inuulit dito gamit yung bagong basa sa DB: baka nagpalit ng
  // password sa pagitan ng dalawang query. Ayaw nating mapalitan ng bagong token yung lumang token
  // (yun mismo yung "refresh forever" na problema sa security review H1).
  if (isTokenStale(req.user!.tokenIssuedAtMs ?? 0, rows[0].password_changed_at)) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
  const user = { userId: req.user!.userId, role: rows[0].user_role };
  return res.json({ token: signToken(user), user });
});

// POST /api/auth/logout — tokens are stateless JWTs with a short expiry, so there is no server-side
// revocation list; the client discards the token. We only write the audit log entry.
authRouter.post("/logout", requireAuth, async (req, res) => {
  await logAudit(req.user!.userId, "logout", "user", req.user!.userId);
  res.json({ ok: true });
});

// ---------- Change password ----------
// Per user yung limit (naka-login na dito), para hindi mahulaan yung old password sa paulit-ulit na try.
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => req.user?.userId ?? "anonymous",
  message: { error: "Too many password change attempts. Please try again later." },
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8), // same rule sa register
});

// POST /api/auth/change-password — kailangan tama yung old password bago palitan.
// Note: 400 (hindi 401) kapag mali yung old password, kasi sa web app ang ibig sabihin ng 401 ay
// expired na yung session at ila-log out niya yung user.
authRouter.post("/change-password", requireAuth, passwordLimiter, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { currentPassword, newPassword } = parsed.data;
  const userId = req.user!.userId;

  const { rows } = await query<{ password_hash: string }>(
    `SELECT password_hash FROM tbl_users WHERE user_id = $1`,
    [userId],
  );
  if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
    return res.status(400).json({ error: "Current password is incorrect" });
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({ error: "New password must be different from the current password" });
  }

  // Same hashing sa register (bcrypt, 10 rounds).
  const hash = await bcrypt.hash(newPassword, 10);
  // password_changed_at: lahat ng token na mas luma dito, hindi na tatanggapin ng requireAuth at ng
  // /auth/refresh (security review H1). Oras ng server yung gamit (hindi NOW() ng database) para
  // iisang orasan lang yung pinagkukumparahan ng token at ng column na ito.
  const changedAt = new Date();
  await query(
    `UPDATE tbl_users SET password_hash = $2, password_changed_at = $3, updated_at = NOW() WHERE user_id = $1`,
    [userId, hash, changedAt],
  );
  await logAudit(userId, "password_changed", "user", userId);
  // Bagong token para sa device na ito para hindi siya ma-log out. Yung ibang session (pati yung
  // token na gamit sa request na ito) 401 na sa susunod na request.
  res.json({ ok: true, token: signToken({ userId, role: req.user!.role }, changedAt.getTime()) });
});

// GET /api/auth/me
authRouter.get("/me", requireAuth, async (req, res) => {
  const { rows } = await query(
    `SELECT user_id, full_name, email, contact_number, user_role FROM tbl_users WHERE user_id = $1`,
    [req.user!.userId],
  );
  res.json(rows[0] ?? null);
});

// ---------- Edit profile ----------
// Per user din yung limit, gaya ng change password.
const profileLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  keyGenerator: (req) => req.user?.userId ?? "anonymous",
  message: { error: "Too many profile updates. Please try again later." },
});

// Full name at contact number lang ang pwedeng palitan dito. Naka-.strict() para kapag may
// ibang field na sinama (email, role, etc.) 400 agad, hindi tahimik na binabalewala.
const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100).optional(), // same rule sa register
    // Numbers, space, +, -, ( ) lang. 7 to 20 characters para kasya sa column.
    contactNumber: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid contact number")
      .max(20)
      .optional(),
  })
  .strict()
  .refine((body) => body.fullName !== undefined || body.contactNumber !== undefined, {
    message: "Nothing to update",
  });

// PATCH /api/auth/me — sariling profile lang (galing sa token yung user id, hindi sa body).
authRouter.patch("/me", requireAuth, profileLimiter, async (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { fullName, contactNumber } = parsed.data;
  const userId = req.user!.userId;

  // Pwedeng pang-login yung contact number, kaya bawal yung number na gamit na ng ibang account.
  // Note: walang UNIQUE sa schema, kaya check lang ito (hindi 100% kapag sabay na sabay yung request).
  if (contactNumber !== undefined) {
    const taken = await query(
      `SELECT 1 FROM tbl_users WHERE contact_number = $2 AND user_id <> $1 LIMIT 1`,
      [userId, contactNumber],
    );
    if (taken.rows.length > 0) {
      return res.status(409).json({ error: "That contact number is already used by another account" });
    }
  }

  // COALESCE: kapag hindi pinasa yung field (null), yung lumang value ang natitira.
  const { rows } = await query(
    `UPDATE tbl_users
        SET full_name = COALESCE($2, full_name),
            contact_number = COALESCE($3, contact_number),
            updated_at = NOW()
      WHERE user_id = $1
      RETURNING user_id, full_name, email, contact_number, user_role`,
    [userId, fullName ?? null, contactNumber ?? null],
  );
  if (!rows[0]) return res.status(404).json({ error: "Account not found" });

  await logAudit(userId, "profile_updated", "user", userId);
  // Same shape sa GET /auth/me para diretso nang magamit ng app.
  res.json(rows[0]);
});
