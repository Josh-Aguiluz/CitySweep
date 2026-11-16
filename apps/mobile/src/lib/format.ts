// SPDX-License-Identifier: HAU
// Maliliit na helper para sa pag-display ng dates at names.

/** "Sep 22, 2026". Tanggap yung buong ISO timestamp na galing sa API. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** "Sep 22, 2026 · 3:05 PM". Para sa status timeline, kung saan mahalaga rin yung oras. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${formatDate(iso)} · ${time}`;
}

/** "Just now", "5m ago", "2h ago", "3d ago", tapos date na kapag lampas isang linggo. */
export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

/** Unang pangalan lang para sa greeting sa Home ("Princess Aguiluz" -> "Princess"). */
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? "";
}
