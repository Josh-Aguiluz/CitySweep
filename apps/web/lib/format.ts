/** "2026-09-25" -> "Sep 25, 2026" (format used across the Figma screens). */
export function formatDate(iso: string): string {
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** ISO timestamp -> "Sep 25, 2026, 3:42 PM" */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/** Route distance. The server draws straight lines (no road network), so it is always an estimate. */
export function distanceText(km: string | null): string {
  const n = km == null ? NaN : Number(km);
  return Number.isFinite(n) ? `${n.toFixed(1)} km (straight-line estimate)` : "—";
}
