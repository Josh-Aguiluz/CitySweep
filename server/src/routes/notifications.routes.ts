import { Router } from "express";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { parseUuid } from "../middleware/validate.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

// GET /api/notifications — Alerts tab (citizen) / Notifications page (staff)
notificationsRouter.get("/", async (req, res) => {
  const { rows } = await query(
    `SELECT notification_id, report_id, type, message, is_read, sent_at
       FROM tbl_notifications WHERE user_id = $1 ORDER BY sent_at DESC LIMIT 50`,
    [req.user!.userId],
  );
  res.json(rows);
});

notificationsRouter.patch("/:id/read", async (req, res) => {
  // Dati diretso sa query yung :id, kaya kapag hindi UUID, nag-e-error yung Postgres at 500 ang labas.
  const id = parseUuid(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid notification id" });
  await query(`UPDATE tbl_notifications SET is_read = TRUE WHERE notification_id = $1 AND user_id = $2`, [
    id,
    req.user!.userId,
  ]);
  res.json({ ok: true });
});
