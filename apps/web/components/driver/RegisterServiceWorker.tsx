// SPDX-License-Identifier: HAU
"use client";

import { useEffect } from "react";

/**
 * Nire-register yung /sw.js (public/sw.js) para installable yung Driver PWA at may offline shell.
 * Production build lang: sa `next dev` nakakagulo yung cache ng service worker sa hot reload,
 * kaya hindi natin siya nire-register doon.
 */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch((err) => {
      // Hindi ito dapat makasira sa app. Gagana pa rin online kahit walang service worker.
      console.warn("Service worker registration failed", err);
    });
  }, []);
  return null;
}
