import type { ReportStatus } from "@/lib/types";

// Status chip order on "Dispatcher / Waste Reports" (Figma). Plain module so server pages can import it too.
export const STATUS_CHIPS: ReportStatus[] = [
  "submitted", "under_validation", "validated", "assigned", "in_progress", "resolved", "rejected", "duplicate",
];
