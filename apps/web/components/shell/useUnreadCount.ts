"use client";

import { useEffect, useState } from "react";
import { getNotifications } from "@/lib/api";

const POLL_MS = 60_000;

/**
 * Unread notification count from GET /notifications (max 50 rows, no count endpoint).
 * Returns 0 while loading or after a failure: the bell never shows an invented number.
 */
export function useUnreadCount(): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      getNotifications()
        .then((rows) => { if (alive) setCount(rows.filter((n) => n.is_read === false).length); })
        .catch(() => { /* ignore: keep the last known count */ });
    };
    refresh();
    const timer = window.setInterval(refresh, POLL_MS);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  return count;
}
