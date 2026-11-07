import type { LucideIcon } from "lucide-react";
import styles from "./ui.module.css";

/** KPI tile from the dispatcher dashboard. `tone` is any CSS color; the icon chip uses it at 12% opacity. */
export function KpiCard({ icon: Icon, value, label, tone }: {
  icon: LucideIcon; value: string | number; label: string; tone: string;
}) {
  return (
    <div className={styles.kpi}>
      <span className={styles.kpiIcon} style={{ color: tone, background: `color-mix(in srgb, ${tone} 12%, transparent)` }}>
        <Icon size={20} strokeWidth={2} />
      </span>
      <div className={styles.kpiValue}>{value}</div>
      <div className={styles.kpiLabel}>{label}</div>
    </div>
  );
}
