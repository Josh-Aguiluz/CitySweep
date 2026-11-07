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

/** Called after a report is synced. Runs in the background; never blocks the citizen. */
export async function classifyReport(reportId: string): Promise<void> {
  const photo = await query<{ photo_url: string }>(
    `SELECT photo_url FROM tbl_report_photos WHERE report_id = $1 ORDER BY uploaded_at ASC LIMIT 1`,
    [reportId],
  );
  let result: AiResult = { status: "unassessed", reason: "no_photo", ms: 0 };
  if (photo.rows[0]) {
    try {
      const res = await fetch(photo.rows[0].photo_url);
      result = await classifyImage(Buffer.from(await res.arrayBuffer()));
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
  // TODO(team): log { reportId, model, promptVersion, ms } for the Appendix Q response-time test.
}
