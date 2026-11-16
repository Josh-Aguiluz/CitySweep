// SPDX-License-Identifier: HAU
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Home, Map as MapIcon, User, type LucideIcon } from "lucide-react";
import styles from "./driver.module.css";

const TABS: { href: string; label: string; icon: LucideIcon; match: (path: string) => boolean }[] = [
  { href: "/driver", label: "Home", icon: Home, match: (p) => p === "/driver" },
  // Kasama yung stop detail sa Route tab kasi doon galing yung driver bago mag-open ng stop.
  { href: "/driver/route", label: "Route", icon: MapIcon, match: (p) => p.startsWith("/driver/route") || p.startsWith("/driver/stops") },
  { href: "/driver/alerts", label: "Alerts", icon: Bell, match: (p) => p.startsWith("/driver/alerts") },
  { href: "/driver/profile", label: "Profile", icon: User, match: (p) => p.startsWith("/driver/profile") },
];

/** Bottom tab bar ng Driver PWA (same style ng citizen app): Home, Route, Alerts, Profile. */
export function DriverTabBar() {
  const pathname = usePathname() ?? "";
  return (
    <nav className={styles.tabBar} aria-label="Driver navigation">
      <div className={styles.tabBarInner}>
        {TABS.map(({ href, label, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <Link
              key={href}
              href={href}
              className={`${styles.tab} ${active ? styles.tabActive : ""}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={22} strokeWidth={active ? 2.4 : 2} />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
