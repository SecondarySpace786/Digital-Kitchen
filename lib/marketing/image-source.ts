import "server-only";
import { readFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { getCloudinaryConfig } from "@/lib/cloudinary";
import { AppError } from "@/lib/errors";
import type { InlineImage } from "./gemini/gateway";

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const MAX_BYTES = 6 * 1024 * 1024;

/** True for images this workspace uploaded or the app ships. */
export function isWorkspaceImage(url: string, restaurantId: string): boolean {
  if (url.startsWith(`/uploads/${restaurantId}/`) || url.startsWith("/demo/")) return !url.includes("..");
  const cloud = getCloudinaryConfig()?.cloudName;
  return Boolean(cloud) && url.startsWith(`https://res.cloudinary.com/${cloud}/`) && url.includes(`/tableos/${restaurantId}/`);
}

const isPublicHttps = (url: string) => {
  const parsed = URL.parse(url);
  return parsed?.protocol === "https:" && !net.isIP(parsed.hostname.replace(/^\[|\]$/g, "")) && parsed.hostname.includes(".");
};

const unusable = () => new AppError("That photo cannot be used as a reference. Upload a JPG, PNG or WebP.", 400, "BAD_REFERENCE");

/**
 * Reads a reference photo. `trusted` is the product photo saved in the menu;
 * any other address must belong to this workspace.
 */
export async function loadReferenceImage(url: string, restaurantId: string, trusted?: string | null): Promise<InlineImage> {
  const inline = url.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (inline) return { mimeType: inline[1], data: inline[2] };
  if (url !== trusted && !isWorkspaceImage(url, restaurantId)) throw unusable();

  if (url.startsWith("/")) {
    const root = path.resolve(process.cwd(), "public");
    const file = path.resolve(root, `.${url}`);
    const mimeType = MIME[path.extname(file).slice(1).toLowerCase()];
    if (!file.startsWith(root + path.sep) || !mimeType) throw unusable();
    const data = await readFile(file).catch(() => null);
    if (!data) throw unusable();
    return { mimeType, data: data.toString("base64") };
  }

  if (!isPublicHttps(url)) throw unusable();
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000) }).catch(() => null);
  const mimeType = response?.headers.get("content-type")?.split(";")[0] ?? "";
  if (!response?.ok || !Object.values(MIME).includes(mimeType)) throw unusable();
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw unusable();
  return { mimeType, data: bytes.toString("base64") };
}
