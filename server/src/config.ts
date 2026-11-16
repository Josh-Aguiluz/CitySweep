// SPDX-License-Identifier: HAU
import "dotenv/config";

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing environment variable: ${name} (see server/.env.example)`);
  }
  return value;
}

// Security review M7: kapag maikli yung secret, kayang hulaan offline gamit ang isang token lang,
// tapos makakagawa na ng token para sa kahit sinong user (pati admin). Kaya ayaw mag-start ng server
// kapag kulang sa 32 characters. Hindi natin pini-print yung mismong value, haba lang.
const JWT_SECRET_MIN_LENGTH = 32;
function jwtSecret(): string {
  const value = required("JWT_SECRET");
  if (value.length < JWT_SECRET_MIN_LENGTH) {
    throw new Error(
      `JWT_SECRET is too short (${value.length} characters). It must be at least ${JWT_SECRET_MIN_LENGTH} ` +
        `characters. Generate one with "openssl rand -hex 64" and put it in server/.env.`,
    );
  }
  return value;
}

// Security review M1: ilang proxy ang nasa harap ng server (Render, Railway, nginx...). Dito kinukuha
// ng Express yung totoong IP ng client para sa rate limit. Default 0 = walang proxy (local dev).
// Number lang ang tinatanggap: yung "true" ay nagtitiwala sa kahit anong X-Forwarded-For, kaya
// kayang pekein ng client yung IP niya at lusutan yung rate limit.
function trustProxy(): number {
  const raw = (process.env.TRUST_PROXY ?? "").trim();
  if (raw === "") return 0;
  if (!/^\d{1,2}$/.test(raw)) {
    throw new Error(
      `TRUST_PROXY must be the number of proxies in front of the server (0 = none, 1 = one proxy). Got "${raw}".`,
    );
  }
  return Number(raw);
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  trustProxy: trustProxy(),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: jwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "1h",
  corsOrigins: (process.env.CORS_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  ai: {
    apiKey: process.env.GEMINI_API_KEY ?? "",
    modelId: process.env.GEMINI_MODEL_ID ?? "gemini-3.5-flash-lite",
    promptVersion: process.env.SEVERITY_PROMPT_VERSION ?? "CitySweep-Severity-Prompt-v1.0",
    timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 10000),
  },
  // Report photos must live in this Supabase Storage bucket. While SUPABASE_URL is blank,
  // POST /reports rejects every photo URL (see services/photoUrl.ts).
  supabase: {
    url: process.env.SUPABASE_URL ?? "",
    bucket: process.env.SUPABASE_BUCKET || "report-photos",
    // Server-only to. Huwag na huwag ipapasa sa mobile app or sa kahit anong response.
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  },
};
