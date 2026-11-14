import Link from "next/link";
import { Bell, ChevronDown, Search } from "lucide-react";
import styles from "./shell.module.css";

interface Props {
  title: string;
  viewLabel: string;
  user: { firstName: string; initial: string };
  unreadCount?: number;
  notificationsHref: string;
}

export function TopBar({ title, viewLabel, user, unreadCount = 0, notificationsHref }: Props) {
  return (
    <header className={styles.topbar}>
      <div className={styles.titleGroup}>
        <h1 className={styles.pageTitle}>{title}</h1>
        <span className={styles.viewPill}>{viewLabel}</span>
      </div>

      <div className={styles.topbarRight}>
        <label className={styles.search}>
          <Search size={16} color="var(--cs-muted)" />
          {/* TODO(team): wire global search (reports, routes, drivers) */}
          <input placeholder="Search reports, routes, drivers…" />
        </label>

        <Link
          href={notificationsHref}
          className={styles.iconBtn}
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount >= 50 ? "50 or more" : unreadCount} unread` : "Notifications"}
        >
          <Bell size={19} strokeWidth={1.8} />
          {unreadCount > 0 && <span className={styles.badgeCount}>{unreadCount >= 50 ? "50+" : unreadCount}</span>}
        </Link>

        <button type="button" className={styles.userMenu}>
          <span className={styles.avatarSm}>{user.initial}</span>
          <span className={styles.userMenuName}>{user.firstName}</span>
          <ChevronDown size={15} color="var(--cs-muted)" />
        </button>
      </div>
    </header>
  );
}
