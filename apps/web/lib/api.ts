// Thin fetch wrapper for the CitySweep API (server/). Session (JWT + user) lives in sessionStorage.
import type {
  AccountStatus, ApiActivity, ApiAuditLog, ApiDriver, ApiDriverRoute, ApiMe, ApiNotification, ApiReport, ApiReportDetail, ApiReportPage,
  ApiRoute, ApiRouteDetail, ApiStats, ApiUser, ClusterRow, HeatPoint, ReportListQuery, ReviewPayload, StopStatus, UserRole,
} from "./types";

export type { UserRole };

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";
const TOKEN_KEY = "cs_token";
const USER_KEY = "cs_user";

export interface SessionUser { userId: string; role: UserRole; fullName: string; }

export class ApiError extends Error {
  status: number;
  /** Parsed JSON error body (e.g. `invalidReportIds` on a 409), when the server sent one. */
  body: unknown;
  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

let token: string | null = null;

export function getToken(): string | null {
  if (token) return token;
  if (typeof window === "undefined") return null;
  try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
}

export function getUser(): SessionUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw) as Partial<SessionUser> | null;
    if (!u || typeof u.userId !== "string" || typeof u.role !== "string" || typeof u.fullName !== "string") return null;
    return u as SessionUser;
  } catch { return null; }
}

export function setSession(t: string, user: SessionUser) {
  token = t;
  try {
    sessionStorage.setItem(TOKEN_KEY, t);
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch { /* storage blocked — keep token in memory only */ }
}

export function clearSession() {
  token = null;
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  } catch { /* ignore */ }
}

/** True if the JWT is malformed or its `exp` claim is in the past. A missing `exp` counts as valid. */
export function isTokenExpired(t: string): boolean {
  try {
    const part = t.split(".")[1];
    if (!part) return true;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="))) as { exp?: unknown };
    if (typeof json.exp !== "number") return false;
    return json.exp * 1000 <= Date.now();
  } catch { return true; }
}

/** Turns whatever the server sent as `error` (string, Zod flatten object, ...) into readable text. */
export function errorText(err: unknown, fallback: string): string {
  if (typeof err === "string" && err) return err;
  if (err && typeof err === "object") {
    const e = err as { formErrors?: unknown; fieldErrors?: Record<string, unknown>; message?: unknown };
    const parts: string[] = [];
    if (Array.isArray(e.formErrors)) parts.push(...e.formErrors.filter((x): x is string => typeof x === "string"));
    if (e.fieldErrors && typeof e.fieldErrors === "object") {
      for (const [k, v] of Object.entries(e.fieldErrors)) {
        if (Array.isArray(v) && v.length) parts.push(`${k}: ${v.join(", ")}`);
      }
    }
    if (parts.length) return parts.join("; ");
    if (typeof e.message === "string" && e.message) return e.message;
  }
  return fallback;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body != null && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const t = getToken();
  if (t) headers.set("Authorization", `Bearer ${t}`);

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0);
  }

  if (!res.ok) {
    // An expired/invalid token on an authenticated call ends the session. (Wrong password on /auth/login has no token.)
    if (res.status === 401 && t) {
      clearSession();
      if (typeof window !== "undefined" && window.location.pathname !== "/login") window.location.assign("/login");
    }
    const body: unknown = await res.json().catch(() => null);
    const raw = body && typeof body === "object" ? (body as { error?: unknown }).error : undefined;
    throw new ApiError(errorText(raw, `Request failed (${res.status})`), res.status, body);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const login = (identifier: string, password: string) =>
  api<{ token: string; user: SessionUser }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password }),
  });

/** Best-effort server logout; always clears the local session. */
export async function logout() {
  try { await api("/auth/logout", { method: "POST" }); } catch { /* best effort */ }
  clearSession();
}

export const getStats = () => api<ApiStats>("/stats");
export const getReports = (status?: string) =>
  api<ApiReport[]>(status ? `/reports?status=${encodeURIComponent(status)}` : "/reports");
/**
 * Isang page ng reports, naka-filter at naka-sort na sa server. Laging may limit/offset dito,
 * kaya { total, limit, offset, reports } yung sagot (hindi plain array gaya ng getReports).
 */
export function getReportsPage(query: ReportListQuery) {
  const p = new URLSearchParams();
  for (const s of query.statuses ?? []) p.append("status", s);
  if (query.category) p.set("category", query.category);
  if (query.severity) p.set("severity", query.severity);
  if (query.from) p.set("from", query.from);
  if (query.to) p.set("to", query.to);
  if (query.q?.trim()) p.set("q", query.q.trim().slice(0, 100)); // 100 chars lang tinatanggap ng server
  if (query.sort) p.set("sort", query.sort);
  p.set("limit", String(query.limit));
  p.set("offset", String(query.offset));
  return api<ApiReportPage>(`/reports?${p.toString()}`);
}
export const getReport = (id: string) => api<ApiReportDetail>(`/reports/${encodeURIComponent(id)}`);
export const getRoutes = () => api<ApiRoute[]>("/routes");
/** Isang route kasama yung stops niya. 404 (ApiError) kapag walang ganung route. */
export const getRoute = (id: string) => api<ApiRouteDetail>(`/routes/${encodeURIComponent(id)}`);
export const reviewReport = (id: string, payload: ReviewPayload) =>
  api<{ ok: true }>(`/reports/${encodeURIComponent(id)}/review`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const getHeatmap = () => api<HeatPoint[]>("/reports/heatmap");
/** eps in metres; only a finite number clamped to 10..1000 is sent. */
export function getClusters(eps?: number) {
  const q = typeof eps === "number" && Number.isFinite(eps)
    ? `?eps=${encodeURIComponent(String(Math.min(1000, Math.max(10, Math.round(eps)))))}`
    : "";
  return api<ClusterRow[]>(`/reports/clusters${q}`);
}
export const getDrivers = () => api<ApiDriver[]>("/drivers");
export const createRoute = (reportIds: string[]) =>
  api<{ routeId: string; stopOrder: string[] }>("/routes", { method: "POST", body: JSON.stringify({ reportIds }) });
export const assignRoute = (routeId: string, driverId: string) =>
  api<{ assignmentId: string }>(`/routes/${encodeURIComponent(routeId)}/assign`, {
    method: "POST",
    body: JSON.stringify({ driverId }),
  });
// Draft route lang ang pwedeng galawin dito. 409 kapag dispatched/completed na, or kapag last stop na
// yung inaalis (i-delete na lang yung buong route sa ganun).
export const deleteRoute = (routeId: string) =>
  api<{ ok: true }>(`/routes/${encodeURIComponent(routeId)}`, { method: "DELETE" });
export const removeRouteStop = (routeId: string, stopId: string) =>
  api<{ ok: true; stopCount: number }>(
    `/routes/${encodeURIComponent(routeId)}/stops/${encodeURIComponent(stopId)}`,
    { method: "DELETE" },
  );

export const getNotifications = () => api<ApiNotification[]>("/notifications");
export const markNotificationRead = (id: string) =>
  api<{ ok: true }>(`/notifications/${encodeURIComponent(id)}/read`, { method: "PATCH" });

// ---- Driver PWA ----
/** null kapag walang naka-assign na open route sa driver. */
export const getDriverRoute = () => api<ApiDriverRoute | null>("/driver/route");
export const updateDriverStop = (stopId: string, status: Exclude<StopStatus, "pending">) =>
  api<{ ok: true; routeCompleted: boolean }>(`/driver/stops/${encodeURIComponent(stopId)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
export const getMe = () => api<ApiMe | null>("/auth/me");

// ---- Account (dispatcher + admin) ----
/** 400 kapag mali yung current password (hindi 401, para hindi ma-log out yung user). */
export async function changePassword(currentPassword: string, newPassword: string) {
  const res = await api<{ ok: true; token?: string }>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  // Old token is dead server-side after this; store the fresh one (same way login does) so the user stays logged in.
  const user = getUser();
  if (res?.token && user) setSession(res.token, user);
  return res;
}
export const getMyActivity = () => api<ApiActivity[]>("/activity/mine");

export const getUsers =() => api<ApiUser[]>("/admin/users");
export const setUserStatus = (id: string, status: AccountStatus) =>
  api<{ ok: true }>(`/admin/users/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
export const createStaff = (payload: {
  fullName: string; email: string; contactNumber?: string; password: string; role: "dispatcher" | "driver" | "admin";
}) => api<{ userId: string }>("/admin/users", { method: "POST", body: JSON.stringify(payload) });
export const setUserRole = (id: string, role: UserRole) =>
  api<{ ok: true }>(`/admin/users/${encodeURIComponent(id)}/role`, { method: "PATCH", body: JSON.stringify({ role }) });
export const getAuditLogs = () => api<ApiAuditLog[]>("/admin/audit-logs");
