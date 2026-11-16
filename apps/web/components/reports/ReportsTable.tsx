"use client";

import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { CATEGORY_LABEL, SEVERITY_LABEL, type WasteReportRow } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { PLACEHOLDER_THUMB } from "@/lib/mappers";
import styles from "./reports.module.css";

/** Severity shown in the table: the dispatcher's verified level wins over the AI estimate. */
export const effectiveSeverity = (r: WasteReportRow) => r.verifiedSeverity ?? r.aiSeverity ?? "unassessed";

// Column widths from Figma (total 885px). table-layout: fixed scales them proportionally on wider screens.
const COLS = [82, 96, 117, 93, 160, 108, 138, 110];

interface Props {
  rows: WasteReportRow[];       // current page
  total: number;                // all matching rows
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  sortDesc: boolean;
  onToggleSort: () => void;
  loading?: boolean;            // true habang kinukuha yung bagong page (naka-dim lang yung lumang rows)
}

/**
 * Mga page number na ipapakita. Kapag marami na (hal. 50 pages sa 1,000 reports), first, last at
 * yung mga katabi lang ng current page; 0 = "…" (may nilaktawan).
 */
function pageList(page: number, pageCount: number): number[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const out: number[] = [];
  for (let n = 1; n <= pageCount; n++) {
    if (n === 1 || n === pageCount || Math.abs(n - page) <= 1) out.push(n);
    else if (out[out.length - 1] !== 0) out.push(0);
  }
  return out;
}

export function ReportsTable({ rows, total, page, pageCount, onPageChange, sortDesc, onToggleSort, loading = false }: Props) {
  return (
    <Card flush>
      <div className={styles.scroll} aria-busy={loading} style={loading ? { opacity: 0.55 } : undefined}>
        <table className={styles.table}>
          <colgroup>
            {COLS.map((w, i) => <col key={i} style={{ width: w }} />)}
          </colgroup>
          <thead>
            <tr>
              <th>Report</th>
              <th>ID</th>
              <th>Category</th>
              <th>Severity</th>
              <th>Landmark / Location</th>
              <th aria-sort={sortDesc ? "descending" : "ascending"}>
                <button type="button" className={styles.sortBtn} onClick={onToggleSort}>
                  Submitted
                  <ChevronDown size={13} className={sortDesc ? "" : styles.sortAsc} />
                </button>
              </th>
              <th>Status</th>
              <th className={styles.right}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={r.thumbnailUrl} alt="" className={styles.thumb} loading="lazy"
                    // 1 hour lang valid yung signed link, kaya kapag hindi na nag-load, placeholder na lang.
                    onError={(e) => { if (!e.currentTarget.src.endsWith(PLACEHOLDER_THUMB)) e.currentTarget.src = PLACEHOLDER_THUMB; }}
                  />
                </td>
                <td className={styles.reportId}>{r.label}</td>
                <td>{CATEGORY_LABEL[r.category]}</td>
                <td>{SEVERITY_LABEL[effectiveSeverity(r)]}</td>
                <td className={styles.muted}>{r.landmark ?? "—"}</td>
                <td className={styles.muted}>{formatDate(r.submittedAt)}</td>
                <td><StatusBadge status={r.status} /></td>
                <td>
                  <div className={styles.actions}>
                    <Link href={`/dispatcher/reports/${r.id}`} className={styles.viewBtn}>View</Link>
                    {/* TODO(team): row menu (Validate / Reject / Mark duplicate) once PATCH /reports/:id/review is wired */}
                    <button type="button" className={styles.moreBtn} aria-label={`More actions for ${r.label}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/icons/more-vertical.svg" alt="" width={16} height={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLS.length} className={styles.empty}>No reports match these filters.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className={styles.pagination}>
        <span className={styles.resultCount}>{total} {total === 1 ? "result" : "results"}</span>
        <nav className={styles.pages} aria-label="Pagination">
          <button
            type="button" className={styles.pageBtn} aria-label="Previous page"
            disabled={page <= 1} onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          {pageList(page, pageCount).map((n, i) => n === 0 ? (
            <span key={`gap-${i}`} aria-hidden style={{ padding: "0 4px" }}>…</span>
          ) : (
            <button
              key={n} type="button"
              className={`${styles.pageBtn} ${n === page ? styles.pageActive : ""}`}
              aria-current={n === page ? "page" : undefined}
              onClick={() => onPageChange(n)}
            >
              {n}
            </button>
          ))}
          <button
            type="button" className={styles.pageBtn} aria-label="Next page"
            disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </nav>
      </div>
    </Card>
  );
}
