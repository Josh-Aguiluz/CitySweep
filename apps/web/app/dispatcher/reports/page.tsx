import { ReportsQueue } from "@/components/reports/ReportsQueue";
import { STATUS_CHIPS } from "@/components/reports/constants";
import { mockWasteReports } from "@/lib/mock-data";
import type { ReportStatus } from "@/lib/types";

/**
 * Figma: "Dispatcher / Waste Reports" (node 48:1693). Uses mock data until the API is wired.
 * Accepts ?status=under_validation (or several: ?status=a&status=b) — the dashboard's
 * "Review Pending Reports" button links here that way.
 */
export default async function WasteReportsPage({ searchParams }: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  const { status } = await searchParams;
  const initialStatuses = [status ?? []].flat()
    .filter((s): s is ReportStatus => (STATUS_CHIPS as string[]).includes(s));

  // TODO(team): replace with GET /api/reports (lib/api.ts) once the server is running.
  return <ReportsQueue reports={mockWasteReports} initialStatuses={initialStatuses} />;
}
