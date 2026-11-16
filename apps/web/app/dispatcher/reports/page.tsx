"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ReportsQueue } from "@/components/reports/ReportsQueue";
import { STATUS_CHIPS } from "@/components/reports/constants";
import { SkeletonRows } from "@/components/ui/AsyncState";
import { Card } from "@/components/ui/Card";
import type { ReportStatus } from "@/lib/types";

/**
 * Figma: "Dispatcher / Waste Reports" (node 48:1693).
 * Yung ReportsQueue na mismo ang kumukuha ng data (GET /reports na may filters + limit/offset),
 * kaya dito binabasa lang natin yung ?status= sa URL para sa unang status chips.
 * Accepts ?status=submitted (or several: ?status=a&status=b).
 */
function WasteReports() {
  const params = useSearchParams();
  const initialStatuses = params.getAll("status")
    .filter((s): s is ReportStatus => (STATUS_CHIPS as string[]).includes(s));
  // key: remount when the URL status changes so the chips re-initialise
  return <ReportsQueue key={initialStatuses.join(",")} initialStatuses={initialStatuses} />;
}

export default function WasteReportsPage() {
  return (
    <Suspense fallback={<Card flush><SkeletonRows rows={6} /></Card>}>
      <WasteReports />
    </Suspense>
  );
}
