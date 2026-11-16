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

// ---------- Token refresh (same idea sa mobile app, apps/mobile/src/lib/api.ts) ----------
// Dati walang refresh sa web, kaya kada 1 hour (JWT_EXPIRES_IN) nala-log out lahat, pati yung driver
// na nasa gitna ng route. Ngayon pinapalitan na yung token habang ginagamit pa yung app.
const REFRESH_TIMEOUT_MS = 8000;

/** Kailan ginawa (iat) at kailan mag-e-expire (exp) yung token, in milliseconds. null kapag hindi mabasa. */
function tokenTimes(t: string): { iat: number | null; exp: number } | null {
  try {
    const part = t.split(".")[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="))) as { iat?: unknown; exp?: unknown };
    if (typeof json.exp !== "number") return null;
    return { iat: typeof json.iat === "number" ? json.iat * 1000 : null, exp: json.exp * 1000 };
  } catch { return null; }
}

/** true kapag lampas kalahati na ng buhay yung token (or expired na), ibig sabihin oras na para i-refresh. */
function pastHalfLife(t: string): boolean {
  const times = tokenTimes(t);
  if (!times) return false; // hindi mabasa, bahala na yung server mag-decide
  const refreshWindow = times.iat ? (times.exp - times.iat) / 2 : 10 * 60 * 1000;
  return times.exp - Date.now() <= refreshWindow;
}

// Isang refresh lang at a time, kahit sabay-sabay yung requests ng page (hal. dashboard + bell).
let refreshing: Promise<string | null> | null = null;

/**
 * POST /auth/refresh. Returns:
 * - bagong token kapag okay (naka-save na rin, same setSession na gamit ng login)
 * - yung lumang token kapag walang net / down yung server (hindi dapat ma-log out dahil lang doon)
 * - null kapag ayaw na talaga ng server (401/403), or nag-log out / nagpalit ng user habang naghihintay
 */
function refreshToken(current: string): Promise<string | null> {
  if (!refreshing) {
    refreshing = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);
      try {
        const res = await fetch(`${API_URL}/auth/refresh`, {
          method: "POST",
          headers: { Authorization: `Bearer ${current}` },
          signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) return null;
        if (!res.ok) return current;
        const body = (await res.json()) as { token?: unknown };
        if (typeof body.token !== "string" || !body.token) return current;
        // Kapag nag-log out or nagpalit ng account habang hinihintay yung refresh, wag nang i-save
        // yung bagong token. Kung hindi, babalik yung login ng dating user kahit naka-log out na.
        if (getToken() !== current) return null;
        const user = getUser();
        if (!user) return current; // walang naka-save na user, hindi natin magagamit yung setSession
        setSession(body.token, user);
        return body.token;
      } catch {
        return current; // network error or timeout: susubukan na lang ulit sa susunod na request
      } finally {
        clearTimeout(timer);
        refreshing = null;
      }
    })();
  }
  return refreshing;
}

/**
 * Tapos na yung session: burahin at bumalik sa /login. Kapag iba na yung naka-save na token
 * (may bagong nag-login habang nasa byahe yung request), hindi natin ginagalaw yung bagong session.
 */
function endSession(t: string) {
  if (getToken() !== t) return;
  clearSession();
  if (typeof window !== "undefined" && window.location.pathname !== "/login") window.location.assign("/login");
}

async function send(path: string, init: RequestInit, t: string | null): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body != null && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (t) headers.set("Authorization", `Bearer ${t}`);
  try {
    return await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0);
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  // Sa login, yung 401 ay maling password lang, kaya walang refresh doon.
  const isLogin = path === "/auth/login";
  let t = getToken();

  // Bago mag-request: i-refresh muna kapag lampas kalahati na ng buhay yung token.
  if (t && !isLogin && pastHalfLife(t)) {
    const fresh = await refreshToken(t);
    if (fresh !== null) {
      t = fresh;
    } else if (getToken() === t) {
      endSession(t);
      throw new ApiError("Your session has expired. Please log in again.", 401);
    } else {
      t = getToken(); // iba na yung naka-login, yung token niya ang gamitin
    }
  }

  let res = await send(path, init, t);

  if (res.status === 401 && t) {
    if (isLogin) {
      endSession(t); // lumang token na naiwan habang nagla-login: burahin lang, gaya ng dati
    } else {
      // 401 kahit may token: subukan munang i-refresh, tapos ulitin yung request nang isang beses.
      const stored = getToken();
      let retryWith: string | null = null;
      if (stored && stored !== t) {
        retryWith = stored; // napalitan na pala ng ibang request yung token habang nasa byahe ito
      } else if (stored === t) {
        const fresh = await refreshToken(t);
        if (fresh === null) endSession(t); // ayaw na ng server (expired, suspended, nagpalit ng password)
        else if (fresh !== t) retryWith = fresh;
        // fresh === t: hindi umabot sa server yung refresh. Hindi natin nila-log out dahil lang doon.
      }
      if (retryWith) {
        res = await send(path, init, retryWith);
        if (res.status === 401) endSession(retryWith);
      }
    }
  }

  if (!res.ok) {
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
