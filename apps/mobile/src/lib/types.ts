// SPDX-License-Identifier: HAU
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
  thumbnail: number | { uri: string } | null; // { uri } galing sa API (signed link); null = walang photo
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

/**
 * Status ng isang report habang nasa offline queue:
 * - queued  = naka-save sa phone, naghihintay ng internet (or uulitin mamaya)
 * - syncing = kasalukuyang ina-upload yung photos / sine-send yung report
 * - failed  = ni-reject ng server or may problema sa photo; naka-save pa rin, pwedeng i-retry
 */
export type QueueStatus = "queued" | "syncing" | "failed";

/** Isang item sa offline queue: yung payload + local photo URIs + clientUuid, plus sync progress. */
export interface QueuedReport {
  clientUuid: string; // same id na ipinapasa sa server, kaya safe mag-retry (idempotent)
  // Kung sinong user ang gumawa nito. Yung may-ari lang ang pwedeng mag-send at makakita nito.
  // Walang laman = lumang item na hindi na alam kung kanino (hindi ginagalaw).
  userId?: string;
  draft: ReportDraft; // payload; draft.photos = local file URIs
  uploadedPaths: (string | null)[]; // storage path per photo; null = hindi pa na-upload
  status: QueueStatus;
  lastError?: string;
  attempts: number;
  queuedAt: string; // ISO
}
