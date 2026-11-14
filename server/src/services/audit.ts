import type { Pool, PoolClient } from "pg";
import { pool } from "../db.js";

// Pass a transaction client as `db` to make the write part of that transaction.
export async function logAudit(
  userId: string,
  action: string,
  entityType: string,
  entityId?: string,
  db: Pool | PoolClient = pool,
) {
  await db.query(
    `INSERT INTO tbl_audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, $2, $3, $4)`,
    [userId, action, entityType, entityId ?? null],
  );
}

export async function logStatusChange(
  reportId: string,
  oldStatus: string | null,
  newStatus: string,
  changedBy: string,
  db: Pool | PoolClient = pool,
) {
  await db.query(
    `INSERT INTO tbl_report_status_history (report_id, old_status, new_status, changed_by)
     VALUES ($1, $2, $3, $4)`,
    [reportId, oldStatus, newStatus, changedBy],
  );
}
