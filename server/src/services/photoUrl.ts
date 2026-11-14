// SPDX-License-Identifier: HAU
import { config } from "../config.js";

// ---------- Storage paths (bagong format) ----------
// Bawat photo ng report naka-save sa private bucket as:  {userId}/{clientUuid}/{index}.{ext}
// Kaya madaling i-check kung sa caller talaga yung photo: tingnan lang yung unang folder.

/** Max na photos per report (Figma: up to 5), so index 0 hanggang 4 lang. */
export const MAX_PHOTOS = 5;

/** Mga tinatanggap na image type at yung katumbas na file extension. */
export const PHOTO_EXT_BY_MIME = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export type PhotoMime = keyof typeof PHOTO_EXT_BY_MIME;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PHOTO_PATH = new RegExp(`^(${UUID})/(${UUID})/([0-${MAX_PHOTOS - 1}])\\.(jpg|png|webp)$`);

/** Binubuo yung storage path. Naka-lowercase lahat para iisa lang ang itsura ng path. */
export function photoPath(userId: string, clientUuid: string, index: number, mime: PhotoMime): string {
  return `${userId.toLowerCase()}/${clientUuid.toLowerCase()}/${index}.${PHOTO_EXT_BY_MIME[mime]}`;
}

/** Shape check lang: mukha ba itong storage path natin (hindi full URL)? */
export function isStoragePhotoPath(value: string): boolean {
  return PHOTO_PATH.test(value);
}

/**
 * Para sa POST /reports: tanggap lang yung path kapag nasa sariling {userId}/ folder ng caller
 * AT para sa report na ito mismo ({clientUuid}). Bawal gamitin yung photo ng ibang user.
 */
export function isOwnPhotoPath(value: string, userId: string, clientUuid: string): boolean {
  const match = PHOTO_PATH.exec(value);
  return !!match && match[1] === userId.toLowerCase() && match[2] === clientUuid.toLowerCase();
}

// ---------- Lumang full-URL check ----------
/**
 * SSRF guard for report photos. The server later fetches the first photo for AI severity,
 * so a photo URL is only accepted when it points at our Supabase Storage bucket:
 *   <SUPABASE_URL>/storage/v1/object/public/<bucket>/...  (or .../sign/<bucket>/...)
 * Fails closed: with SUPABASE_URL unset or invalid, every URL is rejected.
 */
export function isAllowedPhotoUrl(value: string): boolean {
  let allowed: URL;
  let url: URL;
  try {
    allowed = new URL(config.supabase.url);
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== allowed.protocol || url.host !== allowed.host) return false;
  if (url.username || url.password) return false;
  // No encoded slashes or backslashes, and no dot segments once decoded: storage could decode
  // them into a path outside the bucket.
  if (/%2f|%5c|\\/i.test(url.pathname)) return false;
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    return false;
  }
  if (decodedPath.split("/").some((segment) => segment === "." || segment === "..")) return false;
  const bucket = encodeURIComponent(config.supabase.bucket);
  return ["public", "sign"].some((kind) => {
    const prefix = `/storage/v1/object/${kind}/${bucket}/`;
    return url.pathname.startsWith(prefix) && url.pathname.length > prefix.length;
  });
}
