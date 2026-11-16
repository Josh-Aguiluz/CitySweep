// SPDX-License-Identifier: HAU
import { useEffect, useState } from "react";
import { api, onSessionCleared } from "./api";

export interface AppNotification {
  id: string;
  reportId: string | null;
  message: string;
  isRead: boolean;
  sentAt: string; // ISO
}

interface NotificationRow {
  notification_id: string;
  report_id: string | null;
  type: string;
  message: string;
  is_read: boolean;
  sent_at: string;
}

// ---------- Unread count (shared ng Alerts screen at ng badge sa tab bar) ----------
let unread = 0;
const listeners = new Set<(count: number) => void>();

function setUnread(count: number) {
  unread = Math.max(0, count);
  listeners.forEach((listener) => listener(unread));
}

// Pag nag-log out (or na-expire yung session), dapat wala nang badge na maiiwan.
onSessionCleared(() => setUnread(0));

/** Live na unread count. Nag-a-update tuwing may fetch or may na-mark as read. */
export function useUnreadCount(): number {
  const [count, setCount] = useState(unread);
  useEffect(() => {
    setCount(unread);
    listeners.add(setCount);
    return () => {
      listeners.delete(setCount);
    };
  }, []);
  return count;
}

/** GET /notifications (latest 50 lang ang ibinabalik ng server). Ina-update din yung badge. */
export async function fetchNotifications(): Promise<AppNotification[]> {
  const rows = await api<NotificationRow[]>("/notifications");
  const items = rows.map((row) => ({
    id: row.notification_id,
    reportId: row.report_id,
    message: row.message,
    isRead: row.is_read,
    sentAt: row.sent_at,
  }));
  setUnread(items.filter((n) => !n.isRead).length);
  return items;
}

/** PATCH /notifications/:id/read. Binabawasan agad yung badge; ibinabalik kapag nag-fail. */
export async function markNotificationRead(id: string): Promise<void> {
  setUnread(unread - 1);
  try {
    await api(`/notifications/${encodeURIComponent(id)}/read`, { method: "PATCH" });
  } catch (err) {
    setUnread(unread + 1);
    throw err;
  }
}
