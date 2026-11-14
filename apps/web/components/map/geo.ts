import type { HeatSeverity } from "@/lib/types";

/** Default centre: Sapang Biabas, Mabalacat City, Pampanga. */
export const SAPANG_BIABAS_CENTER: [number, number] = [15.1988, 120.6026];
export const DEFAULT_ZOOM = 14;

export type MapSeverity = "high" | "medium" | "low" | "unassessed";

export const SEVERITY_COLOR: Record<MapSeverity, string> = {
  high: "#dc2626",
  medium: "#ea7317",
  low: "#2e9e5b",
  unassessed: "#64748b",
};

/** leaflet.heat has no weights from the API: derive an intensity from severity. */
export function heatIntensity(s: HeatSeverity | undefined): number {
  if (s === "high") return 1.0;
  if (s === "medium") return 0.6;
  if (s === "low") return 0.3;
  return 0.4; // unassessed / null
}

const RANK: Record<MapSeverity, number> = { unassessed: 0, low: 1, medium: 2, high: 3 };
export function maxSeverity(a: HeatSeverity | undefined, b: HeatSeverity | undefined): MapSeverity {
  const ka: MapSeverity = a ?? "unassessed";
  const kb: MapSeverity = b ?? "unassessed";
  return RANK[ka] >= RANK[kb] ? ka : kb;
}
