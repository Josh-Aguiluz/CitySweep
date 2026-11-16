// SPDX-License-Identifier: HAU
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { StatusBadge, statusLabel } from "@/components/ui/StatusBadge";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, getReports } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { shortId } from "@/lib/mappers";
import { CATEGORY_LABEL, SEVERITY_LABEL, type ApiReport, type ReportCategory, type ReportStatus } from "@/lib/types";
import styles from "@/components/ui/data.module.css";

const STATUSES: ReportStatus[] = [
  "submitted", "under_validation", "validated", "rejected", "duplicate", "assigned", "in_progress", "resolved",
];
const CATEGORIES = Object.keys(CATEGORY_LABEL) as ReportCategory[];

/**
 * "Admin / Waste Reports" (restricted): read-only list lang galing sa GET /reports (200 newest).
 * Sadyang walang review actions at walang link papunta sa review page: sa dispatcher lang yung
 * validate / reject / duplicate (server: PATCH /reports/:id/review ay dispatcher only).
 */
export default function AdminReportsPage() {
  const [reports, setReports] = useState<ApiReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<ReportStatus | "">("");
  const [category, setCategory] = useState<ReportCategory | "">("");

  const load = useCallback(() => {
    setError(null);
    setReports(null);
    getReports()
      .then(setReports)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Could not load reports."));
  }, []);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase().replace(/^#/, "");
    return (reports ?? []).filter((r) =>
      (!status || r.status === status)
      && (!category || r.category === category)
      && (!term || r.report_id.toLowerCase().includes(term) || (r.landmark ?? "").toLowerCase().includes(term)));
  }, [reports, q, status, category]);

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <input
          className={`${styles.field} ${styles.search}`} placeholder="Search ID or landmark" aria-label="Search reports"
          value={q} onChange={(e) => setQ(e.target.value)}
        />
        <select className={styles.field} aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as ReportStatus | "")}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
        <select className={styles.field} aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value as ReportCategory | "")}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
        </select>
      </div>

      <Card flush>
        {error ? <ErrorState message={error} onRetry={load} />
          : !reports ? <SkeletonRows rows={6} />
          : reports.length === 0 ? <EmptyState>No reports yet.</EmptyState>
          : shown.length === 0 ? <EmptyState>No reports match your filters.</EmptyState>
          : (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr><th>ID</th><th>Category</th><th>Severity</th><th>Landmark</th><th>Submitted</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.report_id}>
                      <td className={styles.mono} title={r.report_id}>{shortId(r.report_id)}</td>
                      <td>{CATEGORY_LABEL[r.category] ?? r.category}</td>
                      {/* Same rule sa dispatcher table: verified severity muna bago yung AI. */}
                      <td>
                        {SEVERITY_LABEL[r.dispatcher_verified_severity ?? r.ai_severity_level ?? "unassessed"]}
                        {!r.dispatcher_verified_severity && r.ai_severity_level && r.ai_severity_level !== "unassessed"
                          && <span className={styles.muted}> (AI)</span>}
                      </td>
                      <td className={styles.muted}>{r.landmark || "—"}</td>
                      <td className={styles.muted}>{formatDateTime(r.submitted_at)}</td>
                      <td><StatusBadge status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>

      <p className={styles.note}>
        Read-only view of the latest 200 reports{reports ? ` (${shown.length} after filters)` : ""}. Reviewing and
        validating reports is done by dispatchers.
      </p>
    </div>
  );
}
