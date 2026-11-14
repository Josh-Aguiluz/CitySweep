"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import type { NavSection } from "@/lib/nav";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { useUnreadCount } from "./useUnreadCount";
import styles from "./shell.module.css";

interface Props {
  nav: NavSection[];
  roleLabel: "Dispatcher" | "Admin";
  viewLabel: string; // pill next to the page title, e.g. "Dispatcher View"
  user: { name: string; firstName: string; initial: string };
  switchTo?: { label: string; href: string };
  children: React.ReactNode;
}

/** Sidebar + TopBar layout used by every dispatcher and admin page. */
export function AppShell({ nav, roleLabel, viewLabel, user, switchTo, children }: Props) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const unread = useUnreadCount();
  const notificationsHref = roleLabel === "Admin" ? "/admin/notifications" : "/dispatcher/notifications";

  const allItems = nav.flatMap((s) => s.items);
  // Longest matching href wins so "/dispatcher/reports" beats "/dispatcher"
  const active = allItems
    .filter((i) => pathname === i.href || pathname.startsWith(i.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];

  return (
    <div className={styles.app}>
      <Sidebar
        nav={nav}
        activeHref={active?.href}
        roleLabel={roleLabel}
        user={user}
        switchTo={switchTo}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
      />
      <div className={styles.main}>
        <TopBar title={active?.label ?? "Dashboard"} viewLabel={viewLabel} user={user} unreadCount={unread} notificationsHref={notificationsHref} />
        <main className={styles.content}>{children}</main>
      </div>
    </div>
  );
}
