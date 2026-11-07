import { Router } from "express";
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
  const status = req.body?.status;
  if (!["active", "suspended", "deactivated"].includes(status)) {
    return res.status(400).json({ error: "Invalid status" });
  }
  await query(`UPDATE tbl_users SET account_status = $2, updated_at = NOW() WHERE user_id = $1`, [
    req.params.id,
    status,
  ]);
  await logAudit(req.user!.userId, `user_${status}`, "user", req.params.id);
  res.json({ ok: true });
});

// TODO(team): POST /users (create dispatcher/driver accounts), PATCH /users/:id/role

usersRouter.get("/audit-logs", async (_req, res) => {
  const { rows } = await query(
    `SELECT a.*, u.full_name FROM tbl_audit_logs a JOIN tbl_users u ON u.user_id = a.user_id
      ORDER BY logged_at DESC LIMIT 200`,
  );
  res.json(rows);
});
