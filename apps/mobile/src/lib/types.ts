// Keep in sync with server/src/types.ts
export type ReportCategory = "uncollected" | "illegal_dumping" | "missed_schedule" | "other";
export type ReportStatus =
  | "submitted"
  | "under_validation"
  | "validated"
  | "rejected"
  | "duplicate"
  | "assigned"
  | "in_progress"
  | "resolved";

export const CATEGORY_LABEL: Record<ReportCategory, string> = {
  uncollected: "Uncollected Waste",
  illegal_dumping: "Illegal Dumping",
  missed_schedule: "Missed Collection",
  other: "Other",
};

export interface MyReport {
  id: string;
  category: ReportCategory;
  landmark: string;
  status: ReportStatus;
  submittedAt: string; // ISO
  thumbnail: number | { uri: string }; // require(...) for mock, { uri } from API
}

/** A report being built in the 4-step flow, and what sits in the offline queue. */
export interface ReportDraft {
  clientUuid: string;
  photos: string[]; // local file URIs (max 5)
  latitude?: number;
  longitude?: number;
  category?: ReportCategory;
  severityHint?: "low" | "medium" | "high"; // citizen's view; the AI + dispatcher decide the real one
  description?: string;
  landmark?: string;
  aiConsent: boolean;
  createdAt: string;
}
