"use client";

import { useMemo, useState } from "react";
import type { ReportStatus, WasteReportRow } from "@/lib/types";
import { EMPTY_FILTERS, ReportFilters, type ReportFilterValues } from "./ReportFilters";
import { ReportsTable, effectiveSeverity } from "./ReportsTable";
import styles from "./reports.module.css";

const PAGE_SIZE = 20;

/** Local-time YYYY-MM-DD of an ISO timestamp (the date inputs are local dates). */
function localDay(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const time = (iso: string) => new Date(iso).getTime() || 0;

function matches(r: WasteReportRow, f: ReportFilterValues, statuses: ReportStatus[]) {
  const q = f.q.trim().toLowerCase().replace(/^#/, "");
  if (q && !r.id.toLowerCase().includes(q) && !r.label.toLowerCase().includes(q)
    && !(r.landmark ?? "").toLowerCase().includes(q)) return false;
  if (f.category && r.category !== f.category) return false;
  if (f.severity && effectiveSeverity(r) !== f.severity) return false;
  const day = localDay(r.submittedAt);
  if (f.from && day < f.from) return false;
  if (f.to && day > f.to) return false;
  if (statuses.length > 0 && !statuses.includes(r.status)) return false;
  return true;
}

/**
 * "Dispatcher / Waste Reports" body. Filtering happens client-side on the rows passed in.
 * Search / dropdowns / dates apply on "Apply Filters" (or Enter); status chips apply immediately.
 */
export function ReportsQueue({ reports, initialStatuses = [] }: {
  reports: WasteReportRow[];
  initialStatuses?: ReportStatus[];
}) {
  const [draft, setDraft] = useState<ReportFilterValues>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<ReportFilterValues>(EMPTY_FILTERS);
  const [statuses, setStatuses] = useState<ReportStatus[]>(initialStatuses);
  const [sortDesc, setSortDesc] = useState(true);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const rows = reports.filter((r) => matches(r, applied, statuses));
    return rows.sort((a, b) => (sortDesc ? -1 : 1) * (time(a.submittedAt) - time(b.submittedAt)));
  }, [reports, applied, statuses, sortDesc]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const pageRows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  return (
    <div className={styles.stack}>
      <ReportFilters
        draft={draft}
        onDraftChange={setDraft}
        onApply={() => { setApplied(draft); setPage(1); }}
        statuses={statuses}
        onToggleStatus={(s) => {
          setStatuses((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
          setPage(1);
        }}
      />
      <ReportsTable
        rows={pageRows}
        total={filtered.length}
        page={current}
        pageCount={pageCount}
        onPageChange={setPage}
        sortDesc={sortDesc}
        onToggleSort={() => setSortDesc((d) => !d)}
      />
    </div>
  );
}
