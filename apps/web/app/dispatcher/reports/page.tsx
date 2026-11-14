"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ReportsQueue } from "@/components/reports/ReportsQueue";
import { STATUS_CHIPS } from "@/components/reports/constants";
import { ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { Card } from "@/components/ui/Card";
import { ApiError, getReports } from "@/lib/api";
import { toReportRow } from "@/lib/mappers";
import type { ReportStatus, WasteReportRow } from "@/lib/types";

/**
 * Figma: "Dispatcher / Waste Reports" (node 48:1693).
 * Fetches the 200 newest reports once (GET /reports has no filters beyond ?status) and filters client-side.
 * Accepts ?status=submitted (or several: ?status=a&status=b) for the initial status chips.
 */
function WasteReports() {
  const params = useSearchParams();
  const initialStatuses = params.getAll("status")
    .filter((s): s is ReportStatus => (STATUS_CHIPS as string[]).includes(s));
  const statusKey = initialStatuses.join(",");

  const [rows, setRows] = useState<WasteReportRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    setRows(null);
    getReports()
      .then((data) => setRows(data.map(toReportRow)))
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : "Could not load reports."));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error) return <Card><ErrorState message={error} onRetry={load} /></Card>;
  if (!rows) return <Card flush><SkeletonRows rows={6} /></Card>;
  // key: remount when the URL status changes so the chips re-initialise
  return <ReportsQueue key={statusKey} reports={rows} initialStatuses={initialStatuses} />;
}

export default function WasteReportsPage() {
  return (
    <Suspense fallback={<Card flush><SkeletonRows rows={6} /></Card>}>
      <WasteReports />
    </Suspense>
  );
}
