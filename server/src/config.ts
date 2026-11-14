// SPDX-License-Identifier: HAU
import "dotenv/config";

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing environment variable: ${name} (see server/.env.example)`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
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
