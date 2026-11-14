import Link from "next/link";
import { CATEGORY_LABEL, type WasteReportRow } from "@/lib/types";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDate } from "@/lib/format";
import styles from "./dashboard.module.css";

export function RecentReportsTable({ rows }: { rows: WasteReportRow[] }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th style={{ width: 202 }}>Report</th>
          <th style={{ width: 204 }}>Category</th>
          <th style={{ width: 231 }}>Status</th>
          <th style={{ width: 160 }}>Submitted</th>
          <th aria-label="Actions" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>
              <div className={styles.reportCell}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.thumbnailUrl} alt="" className={styles.thumb} />
                <span className={styles.reportId}>{r.label}</span>
              </div>
            </td>
            <td>{CATEGORY_LABEL[r.category]}</td>
            <td><StatusBadge status={r.status} /></td>
            <td className={styles.muted}>{formatDate(r.submittedAt)}</td>
            <td className={styles.actionCell}>
              <Link href={`/dispatcher/reports/${r.id}`} className={styles.viewLink}>View</Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
