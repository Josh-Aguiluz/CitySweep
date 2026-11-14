// SPDX-License-Identifier: HAU
/**
 * Photo upload para sa report (ginagamit ng offline queue).
 * Steps per photo: compress -> hingi ng signed upload URL sa server -> diretso upload sa Supabase Storage.
 * Walang Supabase key dito sa app. Yung signed URL lang ang gamit, at para sa isang file lang yun.
 */
import { Image } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import { manipulateAsync, SaveFormat, type Action } from "expo-image-manipulator";
import { api } from "./api";

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // limit ng bucket: 5 MB
const UPLOAD_MIME = "image/jpeg"; // laging JPEG yung output ng compress natin

// Papaliit nang papaliit. Kadalasan yung una pa lang, pasok na agad sa 5 MB.
const COMPRESS_STEPS = [
  { side: 1600, quality: 0.7 },
  { side: 1280, quality: 0.55 },
  { side: 1024, quality: 0.4 },
];

/** May problema sa mismong photo file (nawala, or sobrang laki pa rin). Hindi ito maaayos ng retry. */
export class PhotoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhotoError";
  }
}

/** Sumagot yung storage pero hindi 2xx. Nasa `status` yung HTTP code. */
export class UploadError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "UploadError";
    this.status = status;
  }
}

function imageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
  });
}

/** Nire-resize at ginagawang JPEG yung photo hanggang mas mababa sa 5 MB. Returns yung bagong file URI. */
export async function compressPhoto(uri: string): Promise<string> {
  const original = await FileSystem.getInfoAsync(uri);
  if (!original.exists) throw new PhotoError("The photo file is no longer on this phone.");
  const { width, height } = await imageSize(uri);

  for (const step of COMPRESS_STEPS) {
    // Yung mas mahabang side lang ang nililimitahan para hindi masira yung aspect ratio.
    // Kapag maliit na talaga yung photo, hindi na nire-resize (ayaw nating i-upscale).
    const actions: Action[] =
      Math.max(width, height) > step.side
        ? [{ resize: width >= height ? { width: step.side } : { height: step.side } }]
        : [];
    const out = await manipulateAsync(uri, actions, { compress: step.quality, format: SaveFormat.JPEG });
    const info = await FileSystem.getInfoAsync(out.uri);
    if (info.exists && info.size <= MAX_PHOTO_BYTES) return out.uri;
    await FileSystem.deleteAsync(out.uri, { idempotent: true }); // malaki pa rin, try yung next step
  }
  throw new PhotoError("The photo is too large to upload, even after compressing.");
}

/**
 * Ina-upload yung isang photo ng report at ibinabalik yung storage path niya.
 * Safe ulitin: parehong path lagi ({userId}/{clientUuid}/{index}.jpg) kaya napapalitan lang yung
 * dati kapag naputol yung naunang upload.
 */
export async function uploadPhoto(clientUuid: string, index: number, localUri: string): Promise<string> {
  const compressed = await compressPhoto(localUri);
  try {
    // 2 tries: kapag expired or invalid na yung signed URL, hihingi tayo ng bago tapos ulit.
    for (let attempt = 0; attempt < 2; attempt++) {
      const signed = await api<{ uploadUrl: string; path: string }>("/reports/photo-upload-url", {
        method: "POST",
        body: JSON.stringify({ clientUuid, index, mimeType: UPLOAD_MIME }),
      });
      const res = await FileSystem.uploadAsync(signed.uploadUrl, compressed, {
        httpMethod: "PUT",
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { "Content-Type": UPLOAD_MIME, "x-upsert": "true" },
      });
      if (res.status >= 200 && res.status < 300) return signed.path;
      const expiredLink = res.status === 400 || res.status === 401 || res.status === 403;
      if (attempt === 0 && expiredLink) continue; // bagong signed URL, isang beses lang
      throw new UploadError(`Photo upload failed (${res.status})`, res.status);
    }
    throw new UploadError("Photo upload failed", 0);
  } finally {
    // Temp file lang yung compressed copy, burahin na para hindi mapuno yung cache.
    if (compressed !== localUri) await FileSystem.deleteAsync(compressed, { idempotent: true }).catch(() => {});
  }
}
