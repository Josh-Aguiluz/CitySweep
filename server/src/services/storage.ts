// SPDX-License-Identifier: HAU
/**
 * Supabase Storage helper para sa private na `report-photos` bucket.
 * Lahat ng tawag dito gumagamit ng service role key, kaya server lang dapat ang gumagamit nito.
 * Yung app, signed URL lang ang nakukuha niya, never yung key mismo.
 */
import { config } from "../config.js";
import { isStoragePhotoPath } from "./photoUrl.js";

const STORAGE_TIMEOUT_MS = 10_000;
const DOWNLOAD_LINK_SECONDS = 60 * 60; // 1 hour lang valid yung link na pang-view ng photo

/** True kapag kumpleto yung SUPABASE_URL at service role key. Kapag kulang, fail closed tayo. */
export function storageConfigured(): boolean {
  if (!config.supabase.serviceRoleKey) return false;
  try {
    new URL(config.supabase.url);
    return true;
  } catch {
    return false;
  }
}

function storageBase(): string {
  if (!storageConfigured()) throw new Error("storage_not_configured");
  return `${config.supabase.url.replace(/\/+$/, "")}/storage/v1`;
}

/** Headers na may service role key. Ginagamit din ng aiSeverity pag magda-download ng photo. */
export function storageAuthHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${config.supabase.serviceRoleKey}`, apikey: config.supabase.serviceRoleKey };
}

/** Direct (authenticated) na URL ng object sa private bucket. Para sa server-side download lang. */
export function storageObjectUrl(path: string): string {
  return `${storageBase()}/object/authenticated/${encodeURIComponent(config.supabase.bucket)}/${path}`;
}

/**
 * Gumagawa ng signed upload URL para sa isang path. Dito diretso mag-a-upload yung phone (PUT).
 * Naka-upsert para safe ulitin: kapag naputol yung upload, pwedeng i-upload ulit sa parehong path.
 */
export async function createSignedUploadUrl(path: string): Promise<string> {
  const base = storageBase();
  const res = await fetch(`${base}/object/upload/sign/${encodeURIComponent(config.supabase.bucket)}/${path}`, {
    method: "POST",
    headers: { ...storageAuthHeaders(), "Content-Type": "application/json", "x-upsert": "true" },
    body: "{}",
    signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`storage_sign_upload_failed_${res.status}`);
  const data = (await res.json()) as { url?: string };
  if (!data.url) throw new Error("storage_sign_upload_no_url");
  return `${base}${data.url}`;
}

/**
 * Chine-check kung nasa bucket na talaga yung mga photo path bago tanggapin yung report.
 * Ibinabalik yung mga path na WALA sa bucket (empty array = kumpleto lahat).
 * Nagth-throw kapag hindi ma-reach yung storage, para hindi tayo manghula.
 */
export async function findMissingPhotos(paths: string[]): Promise<string[]> {
  const base = storageBase();
  // I-group muna per folder ({userId}/{clientUuid}), para isang list call lang kada folder.
  const byFolder = new Map<string, string[]>();
  for (const path of paths) {
    const folder = path.slice(0, path.lastIndexOf("/"));
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), path]);
  }

  const missing: string[] = [];
  for (const [folder, folderPaths] of byFolder) {
    const res = await fetch(`${base}/object/list/${encodeURIComponent(config.supabase.bucket)}`, {
      method: "POST",
      headers: { ...storageAuthHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ prefix: folder, limit: 100, offset: 0 }),
      signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`storage_list_failed_${res.status}`);
    const rows = (await res.json()) as { name?: string; id?: string | null }[];
    // Yung may id lang ang totoong file. Yung walang id, folder lang yun.
    const names = new Set(rows.filter((row) => row.id && row.name).map((row) => row.name));
    for (const path of folderPaths) {
      if (!names.has(path.slice(folder.length + 1))) missing.push(path);
    }
  }
  return missing;
}

/**
 * Ginagawang viewable link yung mga naka-store na photo value.
 * - Storage path (bagong format): signed download URL, or null kapag hindi na-sign.
 * - Lumang full URL (hal. yung sample photos sa seed.sql): ibinabalik lang as is.
 */
export async function resolvePhotoUrls(values: string[]): Promise<(string | null)[]> {
  const paths = [...new Set(values.filter(isStoragePhotoPath))];
  const signed = new Map<string, string>();
  if (paths.length && storageConfigured()) {
    try {
      const base = storageBase();
      const res = await fetch(`${base}/object/sign/${encodeURIComponent(config.supabase.bucket)}`, {
        method: "POST",
        headers: { ...storageAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ expiresIn: DOWNLOAD_LINK_SECONDS, paths }),
        signal: AbortSignal.timeout(STORAGE_TIMEOUT_MS),
      });
      if (res.ok) {
        const rows = (await res.json()) as { path?: string; signedURL?: string; error?: string | null }[];
        for (const row of rows) if (row.path && row.signedURL) signed.set(row.path, `${base}${row.signedURL}`);
      } else {
        console.error(`Photo link signing failed (${res.status})`);
      }
    } catch (err) {
      // Hindi natin ibabagsak yung buong request dahil lang sa photo link. Null na lang yung photo.
      console.error("Photo link signing failed", (err as Error).message);
    }
  }
  return values.map((value) => (isStoragePhotoPath(value) ? (signed.get(value) ?? null) : value));
}
