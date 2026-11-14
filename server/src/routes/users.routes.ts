import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { logAudit } from "../services/audit.js";

/** Admin: Record Management (Table 2) + audit logs. */
export const usersRouter = Router();
usersRouter.use(requireAuth, requireRole("admin"));

usersRouter.get("/users", async (_req, res) => {
  const { rows } = await query(
    `SELECT user_id, full_name, email, contact_number, user_role, account_status, created_at
       FROM tbl_users ORDER BY created_at DESC`,
  );
  res.json(rows);
});

// PATCH /api/admin/users/:id/status — Suspend / Activate buttons in the admin table
usersRouter.patch("/users/:id/status", async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: "Invalid user id" });
  const status = req.body?.status;
  if (!["active", "suspended", "deactivated"].includes(status)) {
    return res.status(400).json({ error: "Invalid status" });
  }
  if (id.data.toLowerCase() === req.user!.userId.toLowerCase() && status !== "active") {
    return res.status(403).json({ error: "You cannot suspend or deactivate your own account" });
  }
  const { rowCount } = await query(`UPDATE tbl_users SET account_status = $2, updated_at = NOW() WHERE user_id = $1`, [
    id.data,
    status,
  ]);
  if (!rowCount) return res.status(404).json({ error: "User not found" });
  await logAudit(req.user!.userId, `user_${status}`, "user", id.data);
  res.json({ ok: true });
});

// POST /api/admin/users — create dispatcher / driver / admin accounts (citizens self-register)
const createStaffSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email().max(100),
  contactNumber: z.string().max(20).optional(),
  password: z.string().min(8),
  role: z.enum(["dispatcher", "driver", "admin"]),
});
usersRouter.post("/users", async (req, res) => {
  const parsed = createStaffSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { fullName, email, contactNumber, password, role } = parsed.data;
  try {
    const { rows } = await query<{ user_id: string }>(
      `INSERT INTO tbl_users (full_name, email, contact_number, password_hash, user_role)
       VALUES ($1, $2, $3, $4, $5) RETURNING user_id`,
      [fullName, email.toLowerCase(), contactNumber ?? null, await bcrypt.hash(password, 10), role],
    );
    await logAudit(req.user!.userId, `user_created_${role}`, "user", rows[0].user_id);
    return res.status(201).json({ userId: rows[0].user_id });
  } catch (err: any) {
    if (err.code === "23505") return res.status(409).json({ error: "Email already registered" });
    throw err;
  }
});

// PATCH /api/admin/users/:id/role — an admin cannot change their own role (no self-demotion)
usersRouter.patch("/users/:id/role", async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const role = z.enum(["citizen", "dispatcher", "driver", "admin"]).safeParse(req.body?.role);
  if (!id.success || !role.success) return res.status(400).json({ error: "Invalid user id or role" });
  if (id.data.toLowerCase() === req.user!.userId.toLowerCase()) {
    return res.status(403).json({ error: "You cannot change your own role" });
  }

  const { rowCount } = await query(`UPDATE tbl_users SET user_role = $2, updated_at = NOW() WHERE user_id = $1`, [
    id.data,
    role.data,
  ]);
  if (!rowCount) return res.status(404).json({ error: "User not found" });
  await logAudit(req.user!.userId, `role_changed_${role.data}`, "user", id.data);
  res.json({ ok: true });
});

usersRouter.get("/audit-logs", async (_req, res) => {
  const { rows } = await query(
    `SELECT a.*, u.full_name FROM tbl_audit_logs a JOIN tbl_users u ON u.user_id = a.user_id
      ORDER BY logged_at DESC LIMIT 200`,
  );
  res.json(rows);
});
