// SPDX-License-Identifier: HAU
import AsyncStorage from "@react-native-async-storage/async-storage";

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

export async function setToken(token: string | null) {
  if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
  else await AsyncStorage.removeItem(TOKEN_KEY);
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers as Record<string, string>),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    // Minsan object yung error (validation details), kaya string lang ang ginagamit na message.
    const message = typeof body.error === "string" ? body.error : `Request failed (${res.status})`;
    throw new ApiError(message, res.status, body);
  }
  return res.json() as Promise<T>;
}

export const login = (identifier: string, password: string) =>
  api<{ token: string; user: { userId: string; role: string; fullName: string } }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password }),
  });

export const register = (body: {
  fullName: string; contactNumber: string; email: string; password: string;
  agreedToPrivacyNotice: true; confirmedAdult: true;
}) => api<{ token: string }>("/auth/register", { method: "POST", body: JSON.stringify(body) });
