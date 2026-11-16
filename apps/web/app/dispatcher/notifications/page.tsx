// SPDX-License-Identifier: HAU
"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, getNotifications, markNotificationRead } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { shortId } from "@/lib/mappers";
import type { ApiNotification } from "@/lib/types";
import styles from "@/components/ui/data.module.css";

/** "Dispatcher / Notifications": GET /notifications (latest 50) + PATCH /notifications/:id/read. */
export default function NotificationsPage() {
  const [items, setItems] = useState<ApiNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    setActionError(null);
    setItems(null);
    getNotifications()
      .then(setItems)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Could not load notifications."));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function markRead(id: string) {
    if (busyId) return;
    setBusyId(id);
    setActionError(null);
    try {
      await markNotificationRead(id);
      // Local update na lang, hindi na kailangang i-reload yung buong list.
      setItems((prev) => prev && prev.map((n) => (n.notification_id === id ? { ...n, is_read: true } : n)));
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : "Could not mark the notification as read.");
    } finally {
      setBusyId(null);
    }
  }

  const unread = (items ?? []).filter((n) => !n.is_read).length;

  return (
    <div className={styles.stack}>
      {actionError && <p className={styles.err} role="alert">{actionError}</p>}

      <Card flush>
        {error ? <ErrorState message={error} onRetry={load} />
          : !items ? <SkeletonRows rows={5} />
          : items.length === 0 ? (
            // Normal lang na walang laman ito: sa ngayon, sa citizens lang nagse-send ng notification yung server.
            <EmptyState>
              No notifications yet. For now the system only sends notifications to citizens, so staff accounts usually have none.
            </EmptyState>
          ) : (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr><th>Time</th><th>Message</th><th>Report</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {items.map((n) => (
                    <tr key={n.notification_id}>
                      <td className={styles.muted}>{formatDateTime(n.sent_at)}</td>
                      <td className={n.is_read ? undefined : styles.mono}>{n.message || n.type.replace(/_/g, " ")}</td>
                      <td>
                        {n.report_id
                          ? <Link href={`/dispatcher/reports/${n.report_id}`} className={styles.link}>{shortId(n.report_id)}</Link>
                          : "—"}
                      </td>
                      <td>
                        {n.is_read ? <span className={styles.muted}>Read</span> : (
                          <Button variant="secondary" size="sm" disabled={busyId !== null} onClick={() => void markRead(n.notification_id)}>
                            {busyId === n.notification_id ? "Saving…" : "Mark as read"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>

      {items && items.length > 0 && (
        <p className={styles.note}>
          {unread} unread of the latest {items.length}. The bell count at the top updates within a minute.
        </p>
      )}
    </div>
  );
}
