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
  id: string;            // report_id (uuid)
  label: string;         // display id: "#" + last 6 chars of the uuid
  category: ReportCategory;
  status: ReportStatus;
  submittedAt: string;   // ISO date
  thumbnailUrl: string;
  landmark?: string;
  aiSeverity?: AiSeverity;
  aiConfidence?: number | null;
  verifiedSeverity?: SeverityLevel | null;
}

export interface RouteRow {
  id: string;            // route_id (uuid)
  driverName: string;
  status: RouteStatus;
  stops: number;
}

// ---- API response shapes (snake_case rows straight from server/) ----
export interface ApiReport {
  report_id: string;
  category: ReportCategory;
  landmark: string | null;
  status: ReportStatus;
  ai_severity_level: AiSeverity;
  ai_confidence_score: string | null;
  dispatcher_verified_severity: SeverityLevel | null;
  submitted_at: string;
  latitude: number;
  longitude: number;
  /** Signed link ng unang photo (1 hour lang valid), or null kapag walang photo / hindi na-sign. */
  thumbnail_url: string | null;
}

/** Filters ng GET /reports. Lahat optional; yung walang laman hindi na isinasama sa query string. */
export interface ReportListQuery {
  statuses?: ReportStatus[];
  category?: ReportCategory | "";
  severity?: AiSeverity | "";
  from?: string; // YYYY-MM-DD
  to?: string;   // YYYY-MM-DD
  q?: string;
  sort?: "asc" | "desc";
  limit: number;
  offset: number;
}

/** GET /reports kapag may `limit` or `offset`: isang page lang, plus yung total ng lahat ng tumugma. */
export interface ApiReportPage {
  total: number;
  limit: number;
  offset: number;
  reports: ApiReport[];
}

export interface ApiStats {
  total_reports: number;
  reports_today: number;
  open_high_severity: number;
  awaiting_review: number;
  avg_resolution_hours: string | null;
  active_drivers: number;
  reportsByStatus: Partial<Record<ReportStatus, number>>;
  routesByStatus: Partial<Record<RouteStatus, number>>;
}

export interface ApiReportDetail {
  report_id: string;
  citizen_id: string;
  category: ReportCategory;
  description: string | null;
  landmark: string | null;
  status: ReportStatus;
  duplicate_of: string | null;
  ai_severity_level: AiSeverity;
  ai_confidence_score: string | null;
  dispatcher_verified_severity: SeverityLevel | null;
  submitted_at: string;
  updated_at: string;
  latitude: number;
  longitude: number;
  photos: { photo_id: string; photo_url: string; uploaded_at: string }[];
  statusHistory: {
    history_id: string;
    old_status: ReportStatus | null;
    new_status: ReportStatus;
    changed_at: string;
    changed_by_name: string | null;
  }[];
}

export interface ApiRoute {
  route_id: string;
  status: RouteStatus;
  total_distance_km: string | null;
  created_at: string;
  /** JSON STRING of a GeoJSON LineString ([lng, lat]) or null when the route has fewer than 2 stops. */
  route_geojson: string | null;
  stop_count: number;
  /** Ilang stop na yung tapos (collected or skipped). */
  done_stop_count: number;
  driver_id: string | null;
  driver_name: string | null;
  assignment_status: string | null;
}

// ---- Driver PWA (GET /driver/route, PATCH /driver/stops/:id) ----
export type StopStatus = "pending" | "arrived" | "collected" | "skipped";
export type AssignmentStatus = "assigned" | "in_progress" | "completed";

/** Isang stop sa GET /routes/:id (dispatcher view, kaya walang photo o coordinates dito). */
export interface ApiRouteStop {
  stop_id: string;
  stop_sequence: number;
  stop_status: StopStatus;
  report_id: string;
  category: ReportCategory;
  landmark: string | null;
  /** Verified severity kung meron, kung wala yung AI severity. */
  severity: AiSeverity | null;
}

/** GET /routes/:id: same fields ng route list, plus yung mga stop na naka-sort na. */
export interface ApiRouteDetail extends ApiRoute {
  stops: ApiRouteStop[];
}

export interface ApiDriverStop {
  stop_id: string;
  stop_sequence: number;
  stop_status: StopStatus;
  planned_arrival: string | null;
  actual_arrival: string | null;
  report_id: string;
  category: ReportCategory;
  landmark: string | null;
  description: string | null;
  /** Verified severity kung meron, kung wala yung AI severity. */
  severity: AiSeverity | null;
  /** Signed link ng unang photo (1 hour lang valid), or null. */
  photo_url: string | null;
  latitude: number;
  longitude: number;
}

export interface ApiDriverRoute {
  assignment_id: string;
  assignment_status: AssignmentStatus;
  route_id: string;
  total_distance_km: string | null;
  route_geojson: string | null;
  stops: ApiDriverStop[];
}

export interface ApiMe {
  user_id: string;
  full_name: string;
  email: string;
  contact_number: string | null;
  user_role: UserRole;
}

export type HeatSeverity =SeverityLevel | "unassessed" | null;
export interface HeatPoint { lat: number; lng: number; severity: HeatSeverity; }
export interface ClusterRow { report_id: string; cluster_id: number | null; }

export interface ApiDriver {
  user_id: string;
  full_name: string;
  contact_number: string | null;
  has_active_route: boolean;
}

export interface ApiNotification {
  notification_id: string;
  report_id: string | null;
  type: string;
  message: string | null;
  is_read: boolean;
  sent_at: string;
}

export type AccountStatus = "active" | "suspended" | "deactivated";
export interface ApiUser {
  user_id: string;
  full_name: string;
  email: string;
  contact_number: string | null;
  user_role: UserRole;
  account_status: AccountStatus;
  created_at: string;
}

export interface ApiAuditLog {
  audit_id: string;
  user_id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  logged_at: string;
  full_name: string;
}

/** GET /activity/mine: sariling audit entries ng naka-login na staff (walang actor name kasi siya lang). */
export type ApiActivity = Pick<ApiAuditLog, "audit_id" | "action" | "entity_type" | "entity_id" | "logged_at">;

export interface ReviewPayload {
  verifiedSeverity: SeverityLevel;
  decision: "validated" | "rejected" | "duplicate";
  duplicateOf?: string;
}
