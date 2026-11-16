// SPDX-License-Identifier: HAU
import * as SecureStore from "expo-secure-store";
import type { MyReport, ReportCategory, ReportStatus } from "./types";

/**
 * Error galing sa server (may HTTP status). Kailangan ito ng offline queue para malaman kung
 * "walang net lang" (walang status, uulitin mamaya) or talagang ni-reject ng server (4xx).
 */
export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(message: string, status: number, body: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000/api";
const TOKEN_KEY = "cs_token";
const REFRESH_TIMEOUT_MS = 8000;
const REQUEST_TIMEOUT_MS = 30000;

// ---------- Token storage (expo-secure-store) ----------
// Naka-encrypt sa phone yung token (Keystore sa Android), hindi na sa plain AsyncStorage.
// May kopya rin sa memory para hindi na basa nang basa sa SecureStore kada request.
let cachedToken: string | null | undefined; // undefined = hindi pa nababasa galing sa phone

async function getToken(): Promise<string | null> {
  if (cachedToken === undefined) {
    cachedToken = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
  }
  return cachedToken;
}

async function storeToken(token: string | null) {
  cachedToken = token;
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

/** Tinatawag pagkatapos mag-login / sign up. Bagong user na ito, kaya burado yung lumang cache. */
export async function setToken(token: string | null) {
  cachedMe = null;
  await storeToken(token);
  if (token) loginListeners.forEach((listener) => listener());
}

// Para sa offline queue: pag may bagong nag-login, kailangan niyang i-check kung may naiwang
// reports yung user na yun sa phone.
const loginListeners = new Set<() => void>();

export function onLogin(listener: () => void): () => void {
  loginListeners.add(listener);
  return () => {
    loginListeners.delete(listener);
  };
}

// ---------- Session listeners ----------
// expired = true kapag yung server/token mismo ang nagsabing tapos na yung session (hindi yung
// user ang pumindot ng Log Out). Ginagamit ng root layout para ibalik sa Login screen.
type SessionListener = (expired: boolean) => void;
const sessionListeners = new Set<SessionListener>();

export function onSessionCleared(listener: SessionListener): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

async function clearSession(expired: boolean) {
  // Kapag sabay-sabay na nag-401 yung mga request, isang beses lang dapat ito tumakbo.
  if (expired && !(await getToken())) return;
  cachedMe = null;
  await storeToken(null).catch(() => {});
  sessionListeners.forEach((listener) => listener(expired));
}

/** Log Out: sinasabihan yung server (para sa audit log), tapos binubura lahat ng naka-save na login. */
export async function logout() {
  const token = await getToken();
  if (token) {
    // Best effort lang ito. Kahit walang net, tuloy pa rin yung log out sa phone.
    fetch(`${API_URL}/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }
  await clearSession(false);
}

// ---------- Token expiry + refresh ----------
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Maliit na base64url decoder para mabasa yung laman ng JWT (walang kailangang library). */
function decodeBase64Url(input: string): string {
  const clean = input.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  let out = "";
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const value = B64.indexOf(clean[i]);
    if (value < 0) throw new Error("bad_base64");
    acc = (acc << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((acc >> bits) & 0xff);
      acc &= (1 << bits) - 1;
    }
  }
  return out;
}

/** Kailan ginawa (iat) at kailan mag-e-expire (exp) yung token, in milliseconds. */
function tokenTimes(token: string): { iat: number | null; exp: number } | null {
  try {
    const payload = JSON.parse(decodeBase64Url(token.split(".")[1] ?? "")) as { iat?: unknown; exp?: unknown };
    if (typeof payload.exp !== "number") return null;
    return { iat: typeof payload.iat === "number" ? payload.iat * 1000 : null, exp: payload.exp * 1000 };
  } catch {
    return null;
  }
}

/**
 * userId ng naka-login ngayon, galing sa `sub` ng naka-save na token (null kapag walang login).
 * Hindi ito tumatawag sa server, kaya gumagana kahit offline. Gamit ito ng offline queue para
 * malaman kung kanino yung bawat naka-queue na report.
 */
export async function getCurrentUserId(): Promise<string | null> {
  const token = await getToken();
  if (!token) return null;
  try {
    const payload = JSON.parse(decodeBase64Url(token.split(".")[1] ?? "")) as { sub?: unknown };
    return typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

// Isang refresh lang at a time, kahit sabay-sabay yung requests ng mga screen.
let refreshing: Promise<string | null> | null = null;

/**
 * POST /auth/refresh. Returns:
 * - bagong token kapag okay
 * - yung lumang token kapag walang net / down yung server (susubukan na lang ulit mamaya)
 * - null kapag ayaw na talaga ng server (expired na or suspended yung account)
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
        const body = (await res.json()) as { token?: string };
        if (!body.token) return current;
        // Kapag nag-log out or nagpalit ng account habang hinihintay yung refresh, wag nang i-save
        // yung bagong token. Kung hindi, babalik yung login ng dating user kahit naka-log out na.
        if (cachedToken !== current) return null;
        await storeToken(body.token);
        return body.token;
      } catch {
        return current;
      } finally {
        clearTimeout(timer);
        refreshing = null;
      }
    })();
  }
  return refreshing;
}

/**
 * Yung token na gagamitin sa request. Nire-refresh muna kapag lampas kalahati na ng buhay niya
 * (or expired na), para tuloy-tuloy yung login habang ginagamit yung app.
 * Note: yung server, valid na token lang ang tinatanggap sa /auth/refresh. Kaya kapag matagal
 * nang expired yung token, null ang balik dito at kailangan nang mag-login ulit.
 */
async function validToken(quiet = false): Promise<string | null> {
  const token = await getToken();
  if (!token) return null;
  const times = tokenTimes(token);
  if (!times) return token; // hindi mabasa, bahala na yung server mag-decide

  const left = times.exp - Date.now();
  const refreshWindow = times.iat ? (times.exp - times.iat) / 2 : 10 * 60 * 1000;
  if (left > refreshWindow) return token;

  const fresh = await refreshToken(token);
  // Yung token na ni-refresh pa rin ba ang naka-save? Kapag iba na (bagong login), wag burahin yung bago.
  if (fresh === null && (await getToken()) === token) {
    // quiet = galing sa startup check, yung index screen na ang bahalang mag-redirect.
    if (quiet) await storeToken(null).catch(() => {});
    else await clearSession(true);
  }
  return fresh;
}

/** Para sa app/index.tsx: may naka-save bang login na pwede pang gamitin? */
export async function restoreSession(): Promise<boolean> {
  return (await validToken(true)) !== null;
}

// ---------- Requests ----------
async function request<T>(path: string, init: RequestInit, withAuth: boolean): Promise<T> {
  const token = withAuth ? await validToken() : null;
  // Walang default na timeout yung fetch sa React Native. Kapag nag-hang yung request (mahina yung
  // signal), hindi na matatapos yung flush ng offline queue at haharangan niya lahat ng susunod.
  // Kaya pinuputol natin. Walang HTTP status yung error nito, kaya "retry later" sa queue.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers as Record<string, string>),
      },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      // 401 kahit may token = expired na or na-suspend yung account. Burahin na yung login.
      // Pero kung iba na yung naka-save na token (may bagong nag-login habang nasa byahe yung
      // request na ito), wag galawin yung bagong session.
      if (res.status === 401 && token && (await getToken()) === token) await clearSession(true);
      // Minsan object yung error (validation details), kaya string lang ang ginagamit na message.
      const message = typeof body.error === "string" ? body.error : `Request failed (${res.status})`;
      throw new ApiError(message, res.status, body);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  return request<T>(path, init, true);
}

// Walang token sa login/register, para yung 401 ng maling password hindi mapagkamalang expired session.
export const login = (identifier: string, password: string) =>
  request<{ token: string; user: { userId: string; role: string; fullName: string } }>(
    "/auth/login",
    { method: "POST", body: JSON.stringify({ identifier, password }) },
    false,
  );

export const register = (body: {
  fullName: string; contactNumber: string; email: string; password: string;
  agreedToPrivacyNotice: true; confirmedAdult: true;
}) => request<{ token: string }>("/auth/register", { method: "POST", body: JSON.stringify(body) }, false);

// ---------- Data para sa mga screen ----------
/** GET /auth/me (same field names sa server). */
export interface Me {
  user_id: string;
  full_name: string;
  email: string;
  contact_number: string | null;
  user_role: string;
}

// Parehong Home at Profile ang gumagamit nito, kaya naka-cache para isang tawag lang.
let cachedMe: Me | null = null;

export async function getMe(): Promise<Me> {
  if (cachedMe) return cachedMe;
  const me = await api<Me | null>("/auth/me");
  if (!me) throw new ApiError("Account not found", 404);
  cachedMe = me;
  return me;
}

/**
 * PATCH /auth/me. Full name at contact number lang ang tinatanggap ng server.
 * Yung sagot ay same shape ng GET /auth/me, kaya pinapalitan na agad yung naka-cache na profile
 * para updated din yung Home at Profile pagbalik.
 */
export async function updateProfile(changes: { fullName?: string; contactNumber?: string }): Promise<Me> {
  const me = await api<Me>("/auth/me", { method: "PATCH", body: JSON.stringify(changes) });
  cachedMe = me;
  return me;
}

/** POST /auth/change-password. 400 kapag mali yung current password (hindi 401, kaya hindi nala-log out). */
export async function changePassword(currentPassword: string, newPassword: string) {
  const res = await api<{ ok: true; token?: string }>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  // Lumang token, patay na sa server. I-save yung bago (parehas ng login) para hindi ma-log out.
  if (res.token) await setToken(res.token);
  return res;
}

/**
 * Kapag validation error (400) galing sa zod, object yung `error` ng server at hindi string.
 * Kinukuha nito yung unang message para may maipakita sa form. null kapag walang makuha.
 */
export function firstValidationError(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  const detail = (err.body as { error?: unknown } | null)?.error;
  if (!detail || typeof detail !== "object") return null;
  const { formErrors, fieldErrors } = detail as { formErrors?: unknown; fieldErrors?: unknown };
  const all: unknown[] = [
    ...(Array.isArray(formErrors) ? formErrors : []),
    ...(fieldErrors && typeof fieldErrors === "object" ? Object.values(fieldErrors).flat() : []),
  ];
  const first = all.find((message) => typeof message === "string" && message);
  return typeof first === "string" ? first : null;
}

interface MyReportRow {
  report_id: string;
  category: ReportCategory;
  landmark: string | null;
  status: ReportStatus;
  submitted_at: string;
  thumbnail_url: string | null;
}

/** GET /reports/mine, newest first. Ginagawang MyReport para sa ReportCard. */
export async function getMyReports(): Promise<MyReport[]> {
  const rows = await api<MyReportRow[]>("/reports/mine");
  return rows.map((row) => ({
    id: row.report_id,
    category: row.category,
    landmark: row.landmark?.trim() || "No landmark given",
    status: row.status,
    submittedAt: row.submitted_at,
    thumbnail: row.thumbnail_url ? { uri: row.thumbnail_url } : null,
  }));
}

/** Isang row ng status history (pinakaluma muna). Para sa timeline sa Report Details. */
export interface StatusHistoryEntry {
  history_id: string;
  old_status: ReportStatus | null; // null sa unang row (kaka-submit pa lang)
  new_status: ReportStatus;
  changed_at: string;
}

/** GET /reports/:id. Yung fields lang na ginagamit ng Report Details screen. */
export interface ReportDetail {
  report_id: string;
  category: ReportCategory;
  landmark: string | null;
  status: ReportStatus;
  submitted_at: string;
  latitude: number | null;
  longitude: number | null;
  photos: { photo_id: string; photo_url: string | null }[]; // photo_url = signed link (may expiry)
  statusHistory: StatusHistoryEntry[];
}

export const getReport = (id: string) => api<ReportDetail>(`/reports/${encodeURIComponent(id)}`);
