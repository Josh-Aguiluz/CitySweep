import type { Pool, PoolClient } from "pg";
import { pool } from "../db.js";

const LABELS: Record<string, string> = {
  submitted: "Submitted",
  under_validation: "Under Validation",
  validated: "Validated",
  rejected: "Rejected",
  duplicate: "marked as Duplicate",
  assigned: "Assigned to a collection crew",
  in_progress: "In Progress (crew on site)",
  resolved: "Resolved",
};

export function statusMessage(reportId: string, status: string) {
  return `Report #${reportId.slice(0, 8)} is now ${LABELS[status] ?? status}`;
}

/**
 * Inserts a "Ticket Status Updates" notification for the report's citizen.
 * Pass a transaction client as `db` to make it part of that transaction.
 */
export async function notifyStatusChange(reportId: string, newStatus: string, db: Pool | PoolClient = pool) {
  await db.query(
    `INSERT INTO tbl_notifications (user_id, report_id, type, message)
     SELECT citizen_id, report_id, 'status_update', $2
       FROM tbl_waste_reports WHERE report_id = $1`,
    [reportId, statusMessage(reportId, newStatus)],
  );
}
