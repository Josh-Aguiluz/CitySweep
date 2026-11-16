// SPDX-License-Identifier: HAU
"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, getMyActivity } from "@/lib/api";
import { actionLabel, entityLabel } from "@/lib/auditLabels";
import { formatDateTime } from "@/lib/format";
import { shortId } from "@/lib/mappers";
import type { ApiActivity } from "@/lib/types";
import styles from "@/components/ui/data.module.css";

/** "Dispatcher / My Activity": GET /activity/mine (sariling actions lang, latest 100). */
export default function MyActivityPage() {
  const [rows, setRows] = useState<ApiActivity[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    setRows(null);
    getMyActivity()
      .then(setRows)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Could not load your activity."));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className={styles.stack}>
      <Card flush>
        {error ? <ErrorState message={error} onRetry={load} />
          : !rows ? <SkeletonRows rows={6} />
          : rows.length === 0 ? <EmptyState>No activity yet. Your sign-ins, report reviews and route actions will show up here.</EmptyState>
          : (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr><th>Time</th><th>Action</th><th>Entity type</th><th>Entity</th></tr>
                </thead>
                <tbody>
                  {rows.map((a) => (
                    <tr key={a.audit_id}>
                      <td>{formatDateTime(a.logged_at)}</td>
                      <td className={styles.mono}>{actionLabel(a.action)}</td>
                      <td>{entityLabel(a.entity_type)}</td>
                      <td className={styles.mono} title={a.entity_id ?? undefined}>{a.entity_id ? shortId(a.entity_id) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
      <p className={styles.note}>Showing your latest 100 actions. Only you and the administrators can see these.</p>
    </div>
  );
}
