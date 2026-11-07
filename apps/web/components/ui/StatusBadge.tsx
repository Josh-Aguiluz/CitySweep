import type { ReportStatus, RouteStatus } from "@/lib/types";
import styles from "./ui.module.css";

type Status = ReportStatus | RouteStatus;

const MAP: Record<Status, { label: string; tone: string }> = {
  submitted: { label: "Submitted", tone: "submitted" },
  under_validation: { label: "Under Validation", tone: "validation" },
  validated: { label: "Validated", tone: "validated" },
  rejected: { label: "Rejected", tone: "rejected" },
  duplicate: { label: "Duplicate", tone: "submitted" },
  assigned: { label: "Assigned", tone: "assigned" },
  in_progress: { label: "In Progress", tone: "progress" },
  resolved: { label: "Resolved", tone: "resolved" },
  draft: { label: "Draft", tone: "submitted" },
  dispatched: { label: "Dispatched", tone: "progress" },
  completed: { label: "Completed", tone: "resolved" },
};

export const statusLabel = (status: Status) => MAP[status].label;

/** Pill with a colored dot. `shape="pill"` = fully rounded (reports), `"tag"` = 6px radius (routes). */
export function StatusBadge({ status, shape = "pill" }: { status: Status; shape?: "pill" | "tag" }) {
  const { label, tone } = MAP[status];
  return (
    <span
      className={`${styles.badge} ${shape === "tag" ? styles.badgeTag : ""}`}
      style={{ color: `var(--st-${tone})`, background: `var(--st-${tone}-bg)` }}
    >
      <span className={styles.badgeDot} />
      {label}
    </span>
  );
}
