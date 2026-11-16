// SPDX-License-Identifier: HAU
// Mirrors the ENUMs in db/schema.sql (Appendix H). Keep these in sync with
// apps/web/lib/types.ts and apps/mobile/src/lib/types.ts.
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

export interface AuthUser {
  userId: string;
  role: UserRole;
  /** Kailan na-issue yung token ng request na ito (ms). Sine-set ng requireAuth, gamit ng /auth/refresh. */
  tokenIssuedAtMs?: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
