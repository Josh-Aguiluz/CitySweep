import { Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth, signToken } from "../middleware/auth.js";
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
  if (!identifier || !password) return res.status(400).json({ error: "Missing credentials" });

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
  const { rows } = await query<{ user_role: UserRole; account_status: string }>(
    `SELECT user_role, account_status FROM tbl_users WHERE user_id = $1`,
    [req.user!.userId],
  );
  if (!rows[0] || rows[0].account_status !== "active") return res.status(403).json({ error: "Account is not active" });
  const user = { userId: req.user!.userId, role: rows[0].user_role };
  return res.json({ token: signToken(user), user });
});

// POST /api/auth/logout — tokens are stateless JWTs with a short expiry, so there is no server-side
// revocation list; the client discards the token. We only write the audit log entry.
authRouter.post("/logout", requireAuth, async (req, res) => {
  await logAudit(req.user!.userId, "logout", "user", req.user!.userId);
  res.json({ ok: true });
});

// GET /api/auth/me
authRouter.get("/me", requireAuth, async (req, res) => {
  const { rows } = await query(
    `SELECT user_id, full_name, email, contact_number, user_role FROM tbl_users WHERE user_id = $1`,
    [req.user!.userId],
  );
  res.json(rows[0] ?? null);
});
