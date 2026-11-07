// Keep in sync with server/src/types.ts and server/db/schema.sql
export type UserRole = "citizen" | "dispatcher" | "driver" | "admin";
export type ReportCategory = "uncollected" | "illegal_dumping" | "missed_schedule" | "other";
export type SeverityLevel = "low" | "medium" | "high";
export type AiSeverity = SeverityLevel | "unassessed";
export type ReportStatus =
  | "submitted"
  | "under_validation"
  | "validated"
  | "rejected"
  | "duplicate"
  | "assigned"
  | "in_progress"
  | "resolved";
export type RouteStatus = "draft" | "dispatched" | "completed";

export const CATEGORY_LABEL: Record<ReportCategory, string> = {
  uncollected: "Uncollected Waste",
  illegal_dumping: "Illegal Dumping",
  missed_schedule: "Missed Collection",
  other: "Other",
};

export const SEVERITY_LABEL: Record<AiSeverity, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  unassessed: "Unassessed",
};

export interface WasteReportRow {
  id: string;            // e.g. "CS-1047"
  category: ReportCategory;
  status: ReportStatus;
  submittedAt: string;   // ISO date
  thumbnailUrl: string;
  landmark?: string;
  purok?: string;        // TODO(team): not in schema.sql yet — derive from the purok boundary polygons (ST_Within)
  aiSeverity?: AiSeverity;
  aiConfidence?: number | null;
  verifiedSeverity?: SeverityLevel | null;
}

export interface RouteRow {
  id: string;            // e.g. "R-204"
  driverName: string;
  status: RouteStatus;
  stops: number;
}
