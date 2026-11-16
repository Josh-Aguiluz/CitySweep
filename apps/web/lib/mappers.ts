import type { ApiReport, WasteReportRow } from "./types";

/** Ginagamit kapag walang photo yung report (or hindi na-sign yung link niya). */
export const PLACEHOLDER_THUMB = "/images/sample-uncollected.png";

/** Display id used everywhere in lists: "#" + the LAST 6 chars of the uuid (full ids stay in hrefs/keys). */
export const shortId = (uuid: string) => "#" + uuid.slice(-6);

/** GeoJSON LineString string ([lng,lat]) -> [lat,lng][] for Leaflet; null when missing or malformed. */
export function parseRouteLine(geojson: string | null): [number, number][] | null {
  if (!geojson) return null;
  try {
    const g = JSON.parse(geojson) as { type?: unknown; coordinates?: unknown } | null;
    if (!g || g.type !== "LineString" || !Array.isArray(g.coordinates)) return null;
    const out: [number, number][] = [];
    for (const c of g.coordinates) {
      if (!Array.isArray(c) || typeof c[0] !== "number" || typeof c[1] !== "number") return null;
      out.push([c[1], c[0]]);
    }
    return out.length >= 2 ? out : null;
  } catch { return null; }
}

export function toReportRow(r: ApiReport): WasteReportRow {
  const conf = r.ai_confidence_score == null ? null : Number(r.ai_confidence_score);
  return {
    id: r.report_id,
    label: shortId(r.report_id),
    category: r.category,
    status: r.status,
    submittedAt: r.submitted_at,
    thumbnailUrl: r.thumbnail_url || PLACEHOLDER_THUMB,
    landmark: r.landmark ?? undefined,
    aiSeverity: r.ai_severity_level,
    aiConfidence: conf != null && Number.isFinite(conf) ? conf : null,
    verifiedSeverity: r.dispatcher_verified_severity,
  };
}
