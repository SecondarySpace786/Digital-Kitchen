import "server-only";
import { lookup } from "node:dns/promises";
import fs from "node:fs/promises";
import { isIP } from "node:net";
import path from "node:path";
import type { AssetEntry, BackupData } from "@/lib/backup/archive";
import { sha256 } from "@/lib/backup/crypto";
import { ENTITIES, type ModelName, type Row } from "@/lib/backup/registry";
import { sharePictureIn } from "@/lib/seo/backup";

const MAX_ASSET_BYTES = 10 * 1024 * 1024;
const MAX_REDIRECTS = 3;

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};
const EXT_MIME = Object.fromEntries(Object.entries(MIME_EXT).map(([mime, ext]) => [ext, mime]));
export const extensionFor = (mime: string) => MIME_EXT[mime];

const FOLDERS: Partial<Record<ModelName, string>> = {
  Restaurant: "restaurant",
  MenuItem: "menu",
  MenuCategory: "categories",
  ComboDeal: "combos",
  User: "staff",
  DeliveryRider: "riders",
};

export function imageReferences(data: BackupData) {
  const references = new Map<string, string>();
  for (const spec of ENTITIES) {
    for (const row of data[spec.model] ?? []) {
      const urls = (spec.imageFields ?? []).map((field) => row[field]);
      if (spec.model === "Restaurant") urls.push(sharePictureIn(row.alertThresholds));
      if (spec.model === "Restaurant" && Array.isArray(row.guestGuideImages)) {
        urls.push(...(row.guestGuideImages as Row[]).map((image) => image?.url));
      }
      for (const url of urls) {
        if (typeof url === "string" && url && !references.has(url)) references.set(url, FOLDERS[spec.model]!);
      }
    }
  }
  return references;
}

function isPrivateAddress(address: string) {
  if (isIP(address) === 6) {
    const lower = address.toLowerCase();
    return lower === "::" || lower === "::1" || /^(fc|fd|fe8|fe9|fea|feb)/.test(lower) || lower.startsWith("::ffff:");
  }
  const [a, b] = address.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/** Image URLs are owner input, so the server must not be steered at internal hosts. */
async function assertPublicHttps(url: URL) {
  if (url.protocol !== "https:") throw new Error("Only https images can be downloaded");
  const addresses = await lookup(url.hostname, { all: true });
  if (addresses.some((entry) => isPrivateAddress(entry.address))) throw new Error("Address is not public");
}

async function download(rawUrl: string) {
  let url = new URL(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHttps(url);
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || !response.body) throw new Error(`Download failed (${response.status})`);
    const mime = response.headers.get("content-type")?.split(";")[0] ?? "";
    if (!extensionFor(mime)) throw new Error("Not a supported image type");

    const parts: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      const part = chunk.value;
      size += part.length;
      if (size > MAX_ASSET_BYTES) throw new Error("Image is larger than 10 MB");
      parts.push(part);
    }
    return { bytes: Buffer.concat(parts), mime };
  }
  throw new Error("Too many redirects");
}

async function readLocal(url: string, restaurantId: string) {
  const root = path.resolve(process.cwd(), "public", "uploads", restaurantId);
  const target = path.resolve(process.cwd(), "public", "uploads", url.slice("/uploads/".length));
  if (!target.startsWith(root + path.sep)) throw new Error("File is outside this restaurant's uploads");
  const mime = EXT_MIME[path.extname(target).slice(1).toLowerCase()];
  if (!mime) throw new Error("Not a supported image type");
  return { bytes: await fs.readFile(target), mime };
}

export const fetchImage = (url: string, restaurantId: string) =>
  url.startsWith("/uploads/") ? readLocal(url, restaurantId) : download(url);

export interface CollectedAssets {
  assets: AssetEntry[];
  missing: Array<{ url: string; reason: string }>;
  files: Map<string, Uint8Array>;
}

export async function collectAssets(
  data: BackupData,
  restaurantId: string,
  onProgress: (done: number, total: number) => void,
  fetcher = fetchImage
): Promise<CollectedAssets> {
  const references = [...imageReferences(data)];
  const result: CollectedAssets = { assets: [], missing: [], files: new Map() };
  for (const [index, [url, folder]] of references.entries()) {
    try {
      const { bytes, mime } = await fetcher(url, restaurantId);
      const hash = sha256(bytes);
      const assetPath = `assets/${folder}/${hash.slice(0, 32)}.${extensionFor(mime)}`;
      result.files.set(assetPath, bytes);
      result.assets.push({ url, path: assetPath, sha256: hash, bytes: bytes.length, mime });
    } catch (error) {
      result.missing.push({ url, reason: error instanceof Error ? error.message : "Unreadable" });
    }
    onProgress(index + 1, references.length);
  }
  return result;
}

/** Name under which a restored file is stored, so repeat restores reuse it. */
export const restoredName = (asset: AssetEntry) => `restored-${asset.sha256.slice(0, 32)}`;
