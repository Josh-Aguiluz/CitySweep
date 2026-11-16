"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, getAuditLogs } from "@/lib/api";
import { actionLabel, entityLabel } from "@/lib/auditLabels";
import { formatDateTime } from "@/lib/format";
import { shortId } from "@/lib/mappers";
import type { ApiAuditLog } from "@/lib/types";
import styles from "@/components/ui/data.module.css";

/** "Admin / Audit Logs": GET /admin/audit-logs (newest 200). */
export default function AuditLogsPage() {
  const [logs, setLogs] = useState<ApiAuditLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");

  const load = useCallback(() => {
    setError(null);
    setLogs(null);
    getAuditLogs()
      .then(setLogs)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Could not load audit logs."));
  }, []);
  useEffect(() => { load(); }, [load]);

  const actions = useMemo(() => [...new Set((logs ?? []).map((l) => l.action))].sort(), [logs]);
  const entities = useMemo(() => [...new Set((logs ?? []).map((l) => l.entity_type))].sort(), [logs]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (logs ?? []).filter((l) =>
      (!action || l.action === action)
      && (!entity || l.entity_type === entity)
      && (!term || (l.full_name ?? "").toLowerCase().includes(term) || (l.entity_id ?? "").toLowerCase().includes(term)));
  }, [logs, q, action, entity]);

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <input
          className={`${styles.field} ${styles.search}`} placeholder="Search actor or entity ID" aria-label="Search audit logs"
          value={q} onChange={(e) => setQ(e.target.value)}
        />
        <select className={styles.field} aria-label="Filter by action" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">All actions</option>
          {actions.map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}
        </select>
        <select className={styles.field} aria-label="Filter by entity type" value={entity} onChange={(e) => setEntity(e.target.value)}>
          <option value="">All entity types</option>
          {entities.map((t) => <option key={t} value={t}>{entityLabel(t)}</option>)}
        </select>
      </div>

      <Card flush>
        {error ? <ErrorState message={error} onRetry={load} />
          : !logs ? <SkeletonRows rows={6} />
          : logs.length === 0 ? <EmptyState>No audit entries yet.</EmptyState>
          : shown.length === 0 ? <EmptyState>No entries match your filters.</EmptyState>
          : (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity type</th><th>Entity</th></tr>
                </thead>
                <tbody>
                  {shown.map((l) => (
                    <tr key={l.audit_id}>
                      <td>{formatDateTime(l.logged_at)}</td>
                      <td>{l.full_name || "—"}</td>
                      <td>{actionLabel(l.action)}</td>
                      <td>{entityLabel(l.entity_type)}</td>
                      <td className={styles.mono} title={l.entity_id ?? undefined}>{l.entity_id ? shortId(l.entity_id) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
      <p className={styles.note}>Showing the latest 200 entries{logs ? ` (${shown.length} after filters)` : ""}. Older entries are not available here.</p>
    </div>
  );
}
