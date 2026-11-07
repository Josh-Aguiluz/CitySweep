// Thin fetch wrapper for the CitySweep API (server/). Stores the JWT in memory + sessionStorage.
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

let token: string | null = null;

export function setToken(t: string | null) {
  token = t;
  if (typeof window !== "undefined") {
    try {
      if (t) sessionStorage.setItem("cs_token", t);
      else sessionStorage.removeItem("cs_token");
    } catch { /* storage blocked — keep in memory only */ }
  }
}

function getToken() {
  if (token) return token;
  if (typeof window === "undefined") return null;
  try { return sessionStorage.getItem("cs_token"); } catch { return null; }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const t = getToken();
  if (t) headers.set("Authorization", `Bearer ${t}`);

  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const login = (identifier: string, password: string) =>
  api<{ token: string; user: { userId: string; role: string; fullName: string } }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password }),
  });
