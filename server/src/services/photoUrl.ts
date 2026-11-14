import { config } from "../config.js";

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
