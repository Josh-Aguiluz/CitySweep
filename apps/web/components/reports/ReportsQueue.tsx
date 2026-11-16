"use client";

import { useEffect, useRef, useState } from "react";
import { ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { Card } from "@/components/ui/Card";
import { ApiError, getReportsPage } from "@/lib/api";
import { toReportRow } from "@/lib/mappers";
import type { ReportStatus, WasteReportRow } from "@/lib/types";
import { EMPTY_FILTERS, ReportFilters, type ReportFilterValues } from "./ReportFilters";
import { ReportsTable } from "./ReportsTable";
import styles from "./reports.module.css";

const PAGE_SIZE = 20;

/**
 * "Dispatcher / Waste Reports" body. Sa server na yung filtering, sorting at pagination
 * (GET /reports?limit=&offset=...), kaya isang page lang (20 rows) yung kinukuha kada request
 * at hindi na limited sa 200 newest.
 * Search / dropdowns / dates apply on "Apply Filters" (or Enter); status chips apply immediately.
 */
export function ReportsQueue({ initialStatuses = [] }: { initialStatuses?: ReportStatus[] }) {
  const [draft, setDraft] = useState<ReportFilterValues>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<ReportFilterValues>(EMPTY_FILTERS);
  const [statuses, setStatuses] = useState<ReportStatus[]>(initialStatuses);
  const [sortDesc, setSortDesc] = useState(true);
  const [page, setPage] = useState(1);

  const [data, setData] = useState<{ rows: WasteReportRow[]; total: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0); // dinadagdagan lang para ulitin yung fetch
  // Bilang ng pinakabagong request. Kapag mabilis magpalit ng filter, yung sagot ng lumang request
  // ay hindi na dapat pumatong sa mas bago.
  const latest = useRef(0);

  useEffect(() => {
    const ticket = ++latest.current;
    setLoading(true);
    setError(null);
    getReportsPage({
      statuses,
      category: applied.category,
      severity: applied.severity,
      from: applied.from,
      to: applied.to,
      q: applied.q,
      sort: sortDesc ? "desc" : "asc",
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    })
      .then((res) => {
        if (ticket !== latest.current) return;
        // Kapag lumampas na yung page sa dulo (hal. nabawasan yung results), bumalik sa last page.
        const lastPage = Math.max(1, Math.ceil(res.total / PAGE_SIZE));
        if (page > lastPage) { setPage(lastPage); return; }
        setData({ rows: res.reports.map(toReportRow), total: res.total });
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (ticket !== latest.current) return;
        setError(e instanceof ApiError ? e.message : "Could not load reports.");
        setLoading(false);
      });
  }, [applied, statuses, sortDesc, page, retry]);

  const pageCount = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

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
      {error && <Card><ErrorState message={error} onRetry={() => setRetry((n) => n + 1)} /></Card>}
      {data ? (
        <ReportsTable
          rows={data.rows}
          total={data.total}
          page={Math.min(page, pageCount)}
          pageCount={pageCount}
          onPageChange={setPage}
          sortDesc={sortDesc}
          onToggleSort={() => { setSortDesc((d) => !d); setPage(1); }}
          loading={loading}
        />
      ) : !error && <Card flush><SkeletonRows rows={6} /></Card>}
    </div>
  );
}
