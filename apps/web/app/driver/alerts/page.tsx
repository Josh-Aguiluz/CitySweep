// SPDX-License-Identifier: HAU
"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import styles from "@/components/driver/driver.module.css";
import { getNotifications, markNotificationRead } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { ApiNotification } from "@/lib/types";

/**
 * Alerts ng driver (GET /notifications).
 * Note: sa ngayon, para sa citizen lang gumagawa ng notification yung server (status updates ng report),
 * kaya kadalasan empty state ang makikita dito. Kapag nagdagdag na ng driver notifications sa server
 * (hal. "may bagong route ka"), lalabas na sila dito nang walang babaguhin.
 */
export default function DriverAlertsPage() {
  const [items, setItems] = useState<ApiNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setItems(null);
    try {
      setItems(await getNotifications());
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function markRead(n: ApiNotification) {
    if (n.is_read) return;
    // Optimistic: markahan agad na nabasa. Kapag pumalya, ibalik sa unread.
    setItems((list) => list?.map((x) => (x.notification_id === n.notification_id ? { ...x, is_read: true } : x)) ?? list);
    try {
      await markNotificationRead(n.notification_id);
    } catch {
      setItems((list) => list?.map((x) => (x.notification_id === n.notification_id ? { ...x, is_read: false } : x)) ?? list);
    }
  }

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>Alerts</h1>
        <p className={styles.subtitle}>Updates about your routes.</p>
      </header>

      {error && <ErrorState message={error} onRetry={load} />}
      {!error && items === null && <SkeletonRows rows={3} height={64} />}

      {!error && items !== null && items.length === 0 && (
        <div className={styles.empty}>
          <div className={styles.emptyIcon}><Bell size={28} /></div>
          <h2 className={styles.emptyTitle}>No alerts yet</h2>
          <p className={styles.muted}>You are all caught up. New alerts will show up here.</p>
        </div>
      )}

      {!error && items !== null && items.length > 0 && (
        <section className={styles.stopList} aria-label="Alerts">
          {items.map((n) => (
            <button
              key={n.notification_id}
              type="button"
              className={`${styles.alert} ${n.is_read ? "" : styles.alertUnread}`}
              onClick={() => markRead(n)}
              aria-label={n.is_read ? undefined : "Unread alert. Tap to mark as read."}
            >
              <span className={`${styles.alertDot} ${n.is_read ? styles.alertDotRead : ""}`} />
              <span style={{ display: "grid", gap: 4 }}>
                <span className={styles.alertMsg}>{n.message ?? "Notification"}</span>
                <span className={styles.muted}>{formatDateTime(n.sent_at)}</span>
              </span>
            </button>
          ))}
        </section>
      )}
    </>
  );
}
