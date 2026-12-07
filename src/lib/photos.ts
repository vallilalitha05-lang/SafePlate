import { ACCEPTED_PHOTO_TYPES, MAX_PHOTO_BYTES, validatePhoto } from "@/lib/validation";

export type PhotoBucket = "inspection-photos" | "remediation-evidence";

/** The part of a Supabase client this needs, so any client instance fits. */
type StorageClient = { storage: { from(bucket: string): { remove(paths: string[]): PromiseLike<unknown> } } };

/**
 * Deletes photos that were uploaded for a submission that then failed, so no
 * unused files are left in storage. Storage policies only allow deleting a
 * photo in the uploader's own folder that no saved record refers to. A failed
 * clean-up is ignored: the person still sees the original error.
 */
export async function removeUnusedPhotos(supabase: StorageClient, bucket: PhotoBucket, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await supabase.storage.from(bucket).remove(paths);
  } catch {
    // Best effort only.
  }
}

// Phone cameras produce photos of 4–12 MB, often over the 5 MB upload limit.
// Before uploading, the browser scales a large photo down and re-encodes it
// as a JPEG, which keeps it readable for an inspection while making it small
// and quick to upload. Small photos are uploaded unchanged.

/** Photos at or under this size are uploaded as they are. */
export const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;
/** Longest side, in pixels, of a resized photo. */
export const MAX_PHOTO_DIMENSION = 2048;
/** Encoding attempts, best quality first, until the result fits the limit. */
const ATTEMPTS = [
  { maxDimension: MAX_PHOTO_DIMENSION, quality: 0.85 },
  { maxDimension: MAX_PHOTO_DIMENSION, quality: 0.7 },
  { maxDimension: 1600, quality: 0.7 },
  { maxDimension: 1280, quality: 0.6 },
] as const;

export type ShrinkResult = { file: File; resized: boolean; originalSize: number };

/** Scale width × height so the longest side is at most `max`, keeping the aspect ratio. Never enlarges. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** "1.2 MB" / "640 KB" */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function jpegName(name: string): string {
  const base = name.replace(/\.[^./\\]+$/, "") || "photo";
  return `${base}.jpg`;
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/**
 * Shrink a large photo in the browser. Returns the original file when it is
 * already small, is not a supported image type (validation rejects it later),
 * or cannot be decoded here; otherwise a resized JPEG.
 */
export async function shrinkPhoto(file: File): Promise<ShrinkResult> {
  const unchanged: ShrinkResult = { file, resized: false, originalSize: file.size };
  if (!(ACCEPTED_PHOTO_TYPES as readonly string[]).includes(file.type)) return unchanged;
  if (file.size <= SHRINK_ABOVE_BYTES) return unchanged;
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return unchanged;

  let bitmap: ImageBitmap | undefined;
  try {
    // Apply the camera's EXIF rotation so portrait photos stay upright.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    let best: Blob | undefined;

    for (const attempt of ATTEMPTS) {
      const size = fitWithin(bitmap.width, bitmap.height, attempt.maxDimension);
      const canvas = document.createElement("canvas");
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext("2d");
      if (!context) return unchanged;
      // JPEG has no transparency: paint a white background for PNG/WebP.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, size.width, size.height);
      context.drawImage(bitmap, 0, 0, size.width, size.height);

      const blob = await encode(canvas, attempt.quality);
      if (!blob) continue;
      if (!best || blob.size < best.size) best = blob;
      if (blob.size <= MAX_PHOTO_BYTES) break;
    }

    // Keep the original if re-encoding did not make it smaller.
    if (!best || best.size >= file.size) return unchanged;
    return {
      file: new File([best], jpegName(file.name), { type: "image/jpeg", lastModified: file.lastModified }),
      resized: true,
      originalSize: file.size,
    };
  } catch {
    return unchanged;
  } finally {
    bitmap?.close();
  }
}

export type PreparedPhoto =
  | { valid: true; file: File; description: string }
  | { valid: false; message: string };

/**
 * Shrink a chosen photo if it is large, then validate the result (type and
 * 5 MB limit). The description says what will be uploaded, for example
 * "fridge.jpg · 1.2 MB (resized from 8.4 MB)".
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const { file: prepared, resized, originalSize } = await shrinkPhoto(file);
  const check = validatePhoto(prepared);
  if (!check.valid) return check;
  const size = formatFileSize(prepared.size);
  return {
    valid: true,
    file: prepared,
    description: resized ? `${prepared.name} · ${size} (resized from ${formatFileSize(originalSize)})` : `${prepared.name} · ${size}`,
  };
}
