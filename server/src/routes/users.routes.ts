import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { PoolClient } from "pg";
import { pool, query } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { logAudit } from "../services/audit.js";
import type { UserRole } from "../types.js";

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

// ---------- Driver na may bukas na route ----------
// Dati pwedeng i-suspend / i-deactivate o palitan ng role yung driver kahit may dispatched na route pa
// siya. Naiipit tuloy yung route: hindi na makapag-update yung driver, at hindi na rin mabura o
// ma-reassign yung dispatched na route, kaya "assigned" / "in_progress" habambuhay yung mga report.
// Ngayon 409 muna hanggang hindi tapos yung route niya.
const DRIVER_BUSY_ERROR = "This driver still has an open route. Reassign or finish their route first.";

/**
 * Nilo-lock yung row ng user para sa buong transaction. Same row ito na nilo-lock ng
 * POST /routes/:id/assign, kaya hindi makakasingit yung bagong assignment habang chine-check natin.
 */
async function lockUser(client: PoolClient, userId: string): Promise<{ user_role: UserRole } | undefined> {
  const { rows } = await client.query<{ user_role: UserRole }>(
    `SELECT user_role FROM tbl_users WHERE user_id = $1 FOR UPDATE`,
    [userId],
  );
  return rows[0];
}

/** "Bukas" = may assignment na hindi pa completed (assigned o in_progress). Same rule sa assign. */
async function driverHasOpenRoute(client: PoolClient, userId: string): Promise<boolean> {
  const open = await client.query(
    `SELECT 1 FROM tbl_dispatch_assignments WHERE driver_id = $1 AND assignment_status <> 'completed' LIMIT 1`,
    [userId],
  );
  return open.rows.length > 0;
}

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
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await lockUser(client, id.data);
    if (!target) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "User not found" });
    }
    // Pag-activate lang yung laging pwede (yun yung paraan para maituloy ulit ng driver yung route niya).
    // Yung suspend / deactivate, bawal habang may bukas pa siyang route.
    if (status !== "active" && target.user_role === "driver" && (await driverHasOpenRoute(client, id.data))) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: DRIVER_BUSY_ERROR });
    }
    await client.query(`UPDATE tbl_users SET account_status = $2, updated_at = NOW() WHERE user_id = $1`, [
      id.data,
      status,
    ]);
    await logAudit(req.user!.userId, `user_${status}`, "user", id.data, client);
    await client.query("COMMIT");
    return res.json({ ok: true });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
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

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const target = await lockUser(client, id.data);
    if (!target) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "User not found" });
    }
    // Kapag inalis sa pagiging driver habang may bukas pang route, wala nang makakapag-update ng stops.
    if (target.user_role === "driver" && role.data !== "driver" && (await driverHasOpenRoute(client, id.data))) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: DRIVER_BUSY_ERROR });
    }
    await client.query(`UPDATE tbl_users SET user_role = $2, updated_at = NOW() WHERE user_id = $1`, [
      id.data,
      role.data,
    ]);
    await logAudit(req.user!.userId, `role_changed_${role.data}`, "user", id.data, client);
    await client.query("COMMIT");
    return res.json({ ok: true });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

usersRouter.get("/audit-logs", async (_req, res) => {
  const { rows } = await query(
    `SELECT a.*, u.full_name FROM tbl_audit_logs a JOIN tbl_users u ON u.user_id = a.user_id
      ORDER BY logged_at DESC LIMIT 200`,
  );
  res.json(rows);
});
