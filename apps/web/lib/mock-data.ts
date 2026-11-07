// TEMPORARY demo data copied from the Figma screens.
// Replace each usage with a call in lib/api.ts once the server endpoints work.
import type { RouteRow, WasteReportRow } from "./types";

export const mockKpis = {
  reportsThisMonth: 128,
  pendingValidation: 14,
  activeRoutes: 3,
  resolvedThisWeek: 22,
  avgResolutionHours: 31,
};

export const mockRecentReports: WasteReportRow[] = [
  { id: "CS-1047", category: "illegal_dumping", status: "validated", submittedAt: "2026-09-25", thumbnailUrl: "/images/sample-illegal-dumping.png" },
  { id: "CS-1046", category: "uncollected", status: "assigned", submittedAt: "2026-09-25", thumbnailUrl: "/images/sample-uncollected.png" },
  { id: "CS-1045", category: "missed_schedule", status: "validated", submittedAt: "2026-09-25", thumbnailUrl: "/images/sample-missed.png" },
  { id: "CS-1044", category: "illegal_dumping", status: "assigned", submittedAt: "2026-09-24", thumbnailUrl: "/images/sample-illegal-dumping.png" },
  { id: "CS-1042", category: "illegal_dumping", status: "in_progress", submittedAt: "2026-09-22", thumbnailUrl: "/images/sample-illegal-dumping.png" },
  { id: "CS-1038", category: "uncollected", status: "under_validation", submittedAt: "2026-09-23", thumbnailUrl: "/images/sample-uncollected.png" },
];

export const mockActiveRoutes: RouteRow[] = [
  { id: "R-204", driverName: "Rolando Mercado", status: "dispatched", stops: 6 },
  { id: "R-203", driverName: "Benjie Santiago", status: "dispatched", stops: 4 },
];

// Figma: "Dispatcher / Waste Reports" (node 48:1693). Same rows, order and thumbnails as the design.
export const mockWasteReports: WasteReportRow[] = [
  { id: "CS-1047", category: "illegal_dumping", status: "validated", submittedAt: "2026-09-25", thumbnailUrl: "/images/sample-illegal-dumping.png", landmark: "Beside Sapang Biabas Elementary School gate", purok: "Purok 1", aiSeverity: "high", verifiedSeverity: "high" },
  { id: "CS-1046", category: "uncollected", status: "assigned", submittedAt: "2026-09-25", thumbnailUrl: "/images/sample-uncollected.png", landmark: "Sapang Biabas public market back alley", purok: "Purok 2", aiSeverity: "medium", verifiedSeverity: "medium" },
  { id: "CS-1045", category: "missed_schedule", status: "validated", submittedAt: "2026-09-25", thumbnailUrl: "/images/sample-missed.png", landmark: "Near the Barangay Health Center", purok: "Purok 3", aiSeverity: "medium", verifiedSeverity: "medium" },
  { id: "CS-1044", category: "illegal_dumping", status: "assigned", submittedAt: "2026-09-24", thumbnailUrl: "/images/sample-bins.jpg", landmark: "Along the Sapang Biabas creek easement", purok: "Purok 4", aiSeverity: "high", verifiedSeverity: "high" },
  { id: "CS-1042", category: "illegal_dumping", status: "in_progress", submittedAt: "2026-09-22", thumbnailUrl: "/images/sample-illegal-dumping.png", landmark: "Near the barangay basketball court", purok: "Purok 2", aiSeverity: "high", verifiedSeverity: "high" },
  { id: "CS-1038", category: "uncollected", status: "under_validation", submittedAt: "2026-09-23", thumbnailUrl: "/images/sample-uncollected.png", landmark: "In front of Aling Nena sari-sari store", purok: "Purok 3", aiSeverity: "medium" },
  { id: "CS-1031", category: "missed_schedule", status: "submitted", submittedAt: "2026-09-24", thumbnailUrl: "/images/sample-missed.png", landmark: "Corner near the chapel", purok: "Purok 1", aiSeverity: "low" },
  { id: "CS-1024", category: "illegal_dumping", status: "resolved", submittedAt: "2026-09-15", thumbnailUrl: "/images/sample-bins.jpg", landmark: "Beside the creek footbridge", purok: "Purok 4", aiSeverity: "high", verifiedSeverity: "high" },
  { id: "CS-1018", category: "uncollected", status: "resolved", submittedAt: "2026-09-10", thumbnailUrl: "/images/sample-cardboard.jpg", landmark: "Near the covered court", purok: "Purok 2", aiSeverity: "medium", verifiedSeverity: "medium" },
  { id: "CS-1009", category: "missed_schedule", status: "resolved", submittedAt: "2026-09-05", thumbnailUrl: "/images/sample-plant.jpg", landmark: "Purok 5, Acacia St.", purok: "Purok 5", aiSeverity: "low", verifiedSeverity: "low" },
  { id: "CS-1003", category: "illegal_dumping", status: "rejected", submittedAt: "2026-09-02", thumbnailUrl: "/images/sample-bottles.jpg", landmark: "Along the national road", purok: "Purok 6", aiSeverity: "medium" },
];
