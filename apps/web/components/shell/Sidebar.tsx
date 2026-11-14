"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Menu, RefreshCw } from "lucide-react";
import type { NavSection } from "@/lib/nav";
import { logout } from "@/lib/api";
import styles from "./shell.module.css";

interface Props {
  nav: NavSection[];
  activeHref?: string;
  roleLabel: string;
  user: { name: string; initial: string };
  switchTo?: { label: string; href: string };
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function Sidebar({ nav, activeHref, roleLabel, user, switchTo, collapsed, onToggleCollapse }: Props) {
  const router = useRouter();
  async function onLogout() {
    await logout();
    router.replace("/login");
  }

  return (
    <aside className={`${styles.sidebar} ${collapsed ? styles.collapsed : ""}`}>
      <div className={styles.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/logo.png" alt="" width={34} height={34} />
        {!collapsed && <span className={styles.brandName}>CitySweep</span>}
      </div>

      <nav className={styles.nav}>
        {nav.map((section) => (
          <div key={section.title} className={styles.navSection}>
            {!collapsed && <div className={styles.navTitle}>{section.title}</div>}
            {section.items.map(({ label, href, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                title={label}
                className={`${styles.navItem} ${href === activeHref ? styles.navItemActive : ""}`}
              >
                <Icon size={20} strokeWidth={1.8} />
                {!collapsed && <span>{label}</span>}
              </Link>
            ))}
          </div>
        ))}
      </nav>

      <div className={styles.sidebarFooter}>
        <div className={styles.userRow}>
          <div className={styles.avatar}>{user.initial}</div>
          {!collapsed && (
            <>
              <div className={styles.userInfo}>
                <div className={styles.userName}>{user.name}</div>
                <span className={styles.roleBadge}>{roleLabel}</span>
              </div>
              <button type="button" className={styles.logout} onClick={onLogout}>
                <LogOut size={18} strokeWidth={1.8} /> Log Out
              </button>
            </>
          )}
        </div>
        {switchTo && !collapsed && (
          <Link href={switchTo.href} className={styles.switchBtn}>
            <RefreshCw size={14} /> {switchTo.label}
          </Link>
        )}
        <button type="button" className={styles.collapseBtn} onClick={onToggleCollapse}>
          <Menu size={16} /> {!collapsed && "Collapse"}
        </button>
      </div>
    </aside>
  );
}
