import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HttpError } from "../../core/http.js";

/**
 * MVP local disk storage (no cloud SDK / no multer).
 * Files live under backend/uploads/photos/ (gitignored). Docker without a volume
 * loses them on rebuild — acceptable for demo; later swap for object storage.
 */
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../uploads");
const PHOTOS = path.join(ROOT, "photos");

const MAX_BYTES = 2.5 * 1024 * 1024;
const ALLOWED = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function ensureUploadDirs() {
  await mkdir(PHOTOS, { recursive: true });
}

/** Accept `data:image/jpeg;base64,...` or raw base64. Returns relative storage_key. */
export async function savePhotoBase64(raw: string, mimeHint?: string | null) {
  await ensureUploadDirs();
  let mime = mimeHint?.toLowerCase() || "image/jpeg";
  let b64 = raw.trim();
  const dataUrl = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(b64);
  if (dataUrl) {
    mime = dataUrl[1].toLowerCase();
    b64 = dataUrl[2];
  }
  const ext = ALLOWED.get(mime);
  if (!ext) throw new HttpError(422, "Faqat JPEG, PNG yoki WebP ruxsat etiladi");

  let buf: Buffer;
  try {
    buf = Buffer.from(b64, "base64");
  } catch {
    throw new HttpError(422, "Rasm base64 noto'g'ri");
  }
  if (!buf.length) throw new HttpError(422, "Rasm bo'sh");
  if (buf.length > MAX_BYTES) throw new HttpError(422, "Rasm 2.5 MB dan katta");

  const key = `photos/${randomUUID()}.${ext}`;
  const full = path.join(ROOT, key);
  await writeFile(full, buf);
  return { storage_key: key, mime_type: mime, bytes: buf.length, sha: createHash("sha256").update(buf).digest("hex").slice(0, 16) };
}

export async function readPhoto(storageKey: string) {
  if (!storageKey.startsWith("photos/") || storageKey.includes("..")) {
    throw new HttpError(404, "Rasm topilmadi");
  }
  try {
    return await readFile(path.join(ROOT, storageKey));
  } catch {
    throw new HttpError(404, "Rasm topilmadi");
  }
}
