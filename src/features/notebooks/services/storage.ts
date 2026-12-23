import { readFile, realpath, open } from "node:fs/promises";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
export function validAssetKey(key: string) { return /^[a-z0-9-]+\/[a-f0-9]{64}\/original\.pdf$/.test(key); }
export function storageRoot() { return path.resolve(process.env.NOTEBOOK_STORAGE_ROOT || ".notebooks/documents"); }
export function configureCloudinary() {
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET, secure: true });
  return cloudinary;
}
async function source(key: string) {
  if (!validAssetKey(key)) throw new Error("NOT_FOUND");
  if (process.env.NOTEBOOK_STORAGE === "cloudinary") return configureCloudinary().utils.private_download_url("dsa-club-notebooks/" + key, "", { resource_type: "raw", type: "authenticated", expires_at: Math.floor(Date.now() / 1000) + 60 });
  if (process.env.NODE_ENV === "production" && process.env.NOTEBOOK_LOCAL_PERSISTENT !== "true") throw new Error("STORAGE_NOT_CONFIGURED");
  const root = await realpath(storageRoot());
  const file = await realpath(path.join(root, key));
  if (!file.startsWith(root + path.sep)) throw new Error("NOT_FOUND");
  return file;
}
export async function readNotebookAsset(key: string): Promise<Buffer> {
  const location = await source(key);
  if (process.env.NOTEBOOK_STORAGE !== "cloudinary") return readFile(location);
  const response = await fetch(location, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error("ASSET_UNAVAILABLE");
  return Buffer.from(await response.arrayBuffer());
}
export function parseByteRange(header: string | null, length: number): { start: number; end: number } | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) throw new Error("RANGE_NOT_SATISFIABLE");
  const start = match[1] ? Number(match[1]) : Math.max(0, length - Number(match[2]));
  const end = match[1] ? (match[2] ? Math.min(Number(match[2]), length - 1) : length - 1) : length - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= length || end < start || (!match[1] && Number(match[2]) <= 0)) throw new Error("RANGE_NOT_SATISFIABLE");
  return { start, end };
}
export async function readPdfBytes(key: string, length: number, range: { start: number; end: number } | null) {
  const location = await source(key);
  if (process.env.NOTEBOOK_STORAGE === "cloudinary") {
    const response = await fetch(location, { cache: "no-store", redirect: "error", headers: range ? { Range: "bytes=" + range.start + "-" + range.end } : {}, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("ASSET_UNAVAILABLE");
    const bytes = Buffer.from(await response.arrayBuffer());
    if (range && response.status === 200 && bytes.length === length) return bytes.subarray(range.start, range.end + 1);
    if (bytes.length !== (range ? range.end - range.start + 1 : length)) throw new Error("ASSET_UNAVAILABLE");
    return bytes;
  }
  const handle = await open(location, "r");
  try {
    if ((await handle.stat()).size !== length) throw new Error("ASSET_UNAVAILABLE");
    const start = range?.start ?? 0, size = range ? range.end - range.start + 1 : length;
    const buffer = Buffer.alloc(size); let offset = 0;
    while (offset < size) { const result = await handle.read(buffer, offset, size - offset, start + offset); if (!result.bytesRead) throw new Error("ASSET_UNAVAILABLE"); offset += result.bytesRead; }
    return buffer;
  } finally { await handle.close(); }
}
