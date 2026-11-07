import Link from "next/link";
import styles from "./ui.module.css";

export function Card({ children, className = "", flush = false }: {
  children: React.ReactNode; className?: string; flush?: boolean;
}) {
  return <section className={`${styles.card} ${flush ? styles.cardFlush : ""} ${className}`}>{children}</section>;
}

/** Card heading row: bold title on the left, green text link on the right ("View all", "Open"). */
export function SectionTitle({ title, action }: { title: string; action?: { label: string; href: string } }) {
  return (
    <div className={styles.sectionTitle}>
      <h2>{title}</h2>
      {action && <Link href={action.href} className={styles.textLink}>{action.label}</Link>}
    </div>
  );
}
