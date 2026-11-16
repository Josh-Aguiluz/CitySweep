// SPDX-License-Identifier: HAU
/**
 * AI severity classification (manuscript: Design of Software, AI Image Classification).
 *
 * Flow: fetch the FIRST photo of the report -> strip EXIF/GPS metadata -> send to Gemini
 * with the approved severity guide -> validate { severity, confidence } -> store.
 * Any failure (no key, timeout > 10 s, invalid JSON) => 'unassessed'. The report is
 * ALWAYS accepted; the dispatcher confirms/overrides later.
 */
import { GoogleGenAI, Type } from "@google/genai";
import sharp from "sharp";
import { z } from "zod";
import { config } from "../config.js";
import { query } from "../db.js";
import { isAllowedPhotoUrl, isStoragePhotoPath } from "./photoUrl.js";
import { storageAuthHeaders, storageObjectUrl } from "./storage.js";

// TODO(team): replace with the FINAL severity guide agreed with the barangay (Appendix Q, Part A-1).
const SEVERITY_PROMPT = `
You rate the severity of a waste site photo for Barangay Sapang Biabas.
Judge only what is visible, using four factors: amount of waste, area involved,
whether it blocks a road/walkway/drainage, and whether hazardous-looking items are visible.
LOW: a few bags or a small pile (< 1 tricycle load), < 2 m², not blocking, no hazardous items.
MEDIUM: 1-3 tricycle loads, 2-10 m², may partly block shoulder/walkway/canal edge.
HIGH: > 3 tricycle loads or a truck-load heap, > 10 m², blocks a lane/entrance/drainage,
OR any visible item that appears hazardous (medical waste/sharps, chemical or paint containers, batteries, oil).
Rate by the highest level shown by any factor. Return JSON only.`;

const resultSchema = z.object({
  severity: z.enum(["low", "medium", "high"]),
  confidence: z.number().min(0).max(1),
});

export type AiResult =
  | { status: "classified"; severity: "low" | "medium" | "high"; confidence: number; ms: number }
  | { status: "unassessed"; reason: string; ms: number };

export async function classifyImage(imageBytes: Buffer): Promise<AiResult> {
  const started = Date.now();
  if (!config.ai.apiKey) return { status: "unassessed", reason: "no_api_key", ms: 0 };

  try {
    // Re-encode to JPEG; sharp drops EXIF (incl. GPS) unless .withMetadata() is called.
    const clean = await sharp(imageBytes).rotate().jpeg({ quality: 85 }).toBuffer();

    const ai = new GoogleGenAI({ apiKey: config.ai.apiKey });
    const call = ai.models.generateContent({
      model: config.ai.modelId,
      contents: [
        { inlineData: { mimeType: "image/jpeg", data: clean.toString("base64") } },
        { text: SEVERITY_PROMPT },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            severity: { type: Type.STRING, enum: ["low", "medium", "high"] },
            confidence: { type: Type.NUMBER },
          },
          required: ["severity", "confidence"],
        },
      },
    });

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), config.ai.timeoutMs),
    );
    const response = await Promise.race([call, timeout]);
    const parsed = resultSchema.safeParse(JSON.parse(response.text ?? ""));
    const ms = Date.now() - started;
    if (!parsed.success) return { status: "unassessed", reason: "invalid_response", ms };
    return { status: "classified", ...parsed.data, ms };
  } catch (err) {
    return { status: "unassessed", reason: (err as Error).message, ms: Date.now() - started };
  }
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
const PHOTO_TIMEOUT_MS = 10_000; // whole download: headers and body

/**
 * Downloads a report photo for classification. The URL is checked again here (stored rows may
 * predate the bucket rule), redirects are refused so the request cannot be bounced to another
 * host, and the download is capped in size and time. Throws on any violation.
 */
export async function downloadPhoto(photoUrl: string): Promise<Buffer> {
  let target = photoUrl;
  let headers: Record<string, string> | undefined;
  if (isStoragePhotoPath(photoUrl)) {
    // Bagong format: storage path sa private bucket, kaya kailangan ng service role key pang-download.
    // Tayo mismo ang bumubuo ng URL mula sa SUPABASE_URL, kaya hindi ito pwedeng mapunta sa ibang host.
    target = storageObjectUrl(photoUrl); // nagta-throw kapag walang storage config (fail closed)
    headers = storageAuthHeaders();
  } else if (!isAllowedPhotoUrl(photoUrl)) {
    throw new Error("photo_url_not_allowed");
  }
  const res = await fetch(target, { headers, redirect: "error", signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) });
  if (!res.ok || !res.body) throw new Error(`photo_fetch_failed_${res.status}`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_PHOTO_BYTES) {
    await res.body.cancel();
    throw new Error("photo_too_large");
  }
  // Content-Length can be missing or wrong, so the body is also counted while it is read.
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_PHOTO_BYTES) {
      await reader.cancel();
      throw new Error("photo_too_large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Called after a report is synced. Runs in the background; never blocks the citizen. */
export async function classifyReport(reportId: string): Promise<void> {
  const photo = await query<{ photo_url: string }>(
    `SELECT photo_url FROM tbl_report_photos WHERE report_id = $1 ORDER BY uploaded_at ASC LIMIT 1`,
    [reportId],
  );
  let result: AiResult = { status: "unassessed", reason: "no_photo", ms: 0 };
  if (photo.rows[0]) {
    try {
      result = await classifyImage(await downloadPhoto(photo.rows[0].photo_url));
    } catch (err) {
      result = { status: "unassessed", reason: (err as Error).message, ms: 0 };
    }
  }
  await query(
    `UPDATE tbl_waste_reports
       SET ai_severity_level = $2, ai_confidence_score = $3, updated_at = NOW()
     WHERE report_id = $1`,
    [
      reportId,
      result.status === "classified" ? result.severity : "unassessed",
      result.status === "classified" ? result.confidence.toFixed(2) : null,
    ],
  );
  logAiCall(reportId, result);
}

/**
 * Isang JSON line kada AI call (stdout), para sa Appendix Q response-time at accuracy test.
 * Walang binago sa schema; sa server log lang ito. Pwedeng i-filter gamit yung "event":"ai_severity".
 * ms = tagal ng Gemini call lang (0 kapag hindi umabot sa Gemini, hal. walang photo or API key).
 */
function logAiCall(reportId: string, result: AiResult): void {
  try {
    console.log(
      JSON.stringify({
        event: "ai_severity",
        at: new Date().toISOString(),
        reportId,
        model: config.ai.modelId,
        ms: result.ms,
        ...(result.status === "classified"
          ? { severity: result.severity, confidence: result.confidence }
          : { severity: "unassessed", fallbackReason: oneLine(result.reason) }),
      }),
    );
  } catch {
    // Hindi dapat masira yung classification dahil lang sa logging.
  }
}

/** Yung error message ng Gemini minsan mahaba at maraming linya; pinapaikli para isang line lang. */
function oneLine(reason: string): string {
  return reason.replace(/\s+/g, " ").trim().slice(0, 200);
}
