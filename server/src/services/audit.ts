import { query } from "../db.js";

export async function logAudit(userId: string, action: string, entityType: string, entityId?: string) {
  await query(
    `INSERT INTO tbl_audit_logs (user_id, action, entity_type, entity_id) VALUES ($1, $2, $3, $4)`,
    [userId, action, entityType, entityId ?? null],
  );
}

export async function logStatusChange(
  reportId: string,
  oldStatus: string | null,
  newStatus: string,
  changedBy: string,
) {
  await query(
    `INSERT INTO tbl_report_status_history (report_id, old_status, new_status, changed_by)
     VALUES ($1, $2, $3, $4)`,
    [reportId, oldStatus, newStatus, changedBy],
  );
}
