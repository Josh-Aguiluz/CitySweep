// SPDX-License-Identifier: HAU
// Mga shared na helper para sa stops ng driver (labels, kulay, at kung anong buttons ang pwede).
import type { ApiDriverStop, StopStatus } from "@/lib/types";

export const STOP_LABEL: Record<StopStatus, string> = {
  pending: "Pending",
  arrived: "Arrived",
  collected: "Collected",
  skipped: "Skipped",
};

/** Tone = yung status color tokens sa globals.css (--st-<tone> at --st-<tone>-bg). */
export const STOP_TONE: Record<StopStatus, string> = {
  pending: "submitted",
  arrived: "progress",
  collected: "resolved",
  skipped: "rejected",
};

// Hex ito kasi ginagamit sa loob ng Leaflet divIcon (HTML string), hindi doon umaabot yung CSS variables
// natin nang maayos. Same values sila ng --st-* tokens sa globals.css.
export const STOP_COLOR: Record<StopStatus, string> = {
  pending: "#64748b",
  arrived: "#ea7317",
  collected: "#2e9e5b",
  skipped: "#dc2626",
};

/**
 * Anong status ang pwedeng puntahan mula sa current status:
 * pending -> arrived o skipped, arrived -> collected o skipped. Tapos na kapag collected/skipped.
 * (Mas strict ito nang konti kaysa sa server: doon pwede pa ang pending -> collected, pero dito
 * kailangan munang mag-Arrived para may actual arrival time bago mag-Collected.)
 */
export function canMoveTo(current: StopStatus, next: Exclude<StopStatus, "pending">): boolean {
  if (current === "pending") return next === "arrived" || next === "skipped";
  if (current === "arrived") return next === "collected" || next === "skipped";
  return false;
}

export const isDone = (s: ApiDriverStop) => s.stop_status === "collected" || s.stop_status === "skipped";

/** Pangalan ng stop sa listahan: landmark kung meron, kung wala "Stop N". */
export const stopName = (s: ApiDriverStop) => s.landmark?.trim() || `Stop ${s.stop_sequence}`;
