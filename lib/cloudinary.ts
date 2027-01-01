import "server-only";
import { logError } from "@/lib/log";
import { fetchOutside } from "@/lib/outside";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { AppError } from "@/lib/errors";

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

export interface UploadImageResult {
  url: string;
  publicId: string;
  provider: "cloudinary" | "local";
}

export function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }

  return { cloudName, apiKey, apiSecret };
}

export function isCloudinaryConfigured(): boolean {
  return getCloudinaryConfig() !== null;
}

/**
 * Extracts a Cloudinary public_id from a res.cloudinary.com URL when possible.
 */
export function extractCloudinaryPublicIdFromUrl(url: string): string | null {
  if (!url.includes("res.cloudinary.com/")) return null;
  const match = url.match(/\/upload\/(?:v\d+\/)?(.+?)\.[a-z0-9]+(?:\?.*)?$/i);
  return match?.[1] ?? null;
}

/**
 * Uploads an image file to Cloudinary when configured, or falls back to local
 * disk storage under public/uploads/<restaurantId>/.
 */
export async function uploadTenantImage(params: {
  file: File;
  ext: string;
  restaurantId: string;
  folder: string;
  /** Fixed file name: uploading the same name again reuses the file. */
  name?: string;
}): Promise<UploadImageResult> {
  const safeTenant = (params.restaurantId || "workspace").replace(
    /[^a-zA-Z0-9_-]/g,
    ""
  );
  const safeFolder =
    params.folder.toLowerCase().replace(/[^a-z0-9_-]/g, "") || "general";
  const cfg = getCloudinaryConfig();

  if (cfg) {
    const timestamp = Math.floor(Date.now() / 1000);
    const targetFolder = `tableos/${safeTenant}/${safeFolder}`;
    const publicIdParam = params.name ? `&public_id=${params.name}` : "";
    const paramsToSign = `folder=${targetFolder}${publicIdParam}&timestamp=${timestamp}${cfg.apiSecret}`;
    const signature = crypto
      .createHash("sha1")
      .update(paramsToSign)
      .digest("hex");

    const cloudForm = new FormData();
    cloudForm.append("file", params.file);
    cloudForm.append("api_key", cfg.apiKey);
    cloudForm.append("timestamp", String(timestamp));
    cloudForm.append("folder", targetFolder);
    cloudForm.append("signature", signature);
    if (params.name) cloudForm.append("public_id", params.name);

    const uploadRes = await fetchOutside(
      "Image storage",
      `https://api.cloudinary.com/v1_1/${cfg.cloudName}/image/upload`,
      {
        method: "POST",
        body: cloudForm,
      },
      30_000
    );
    const uploadJson = await uploadRes.json().catch(() => ({}));
    if (!uploadRes.ok || !uploadJson?.secure_url || !uploadJson?.public_id) {
      console.error("[CLOUDINARY_UPLOAD_ERROR]", uploadRes.status, uploadJson?.error?.message);
      throw new AppError(
        "The image could not be stored. Please try again.",
        502,
        "CLOUDINARY_UPLOAD_FAILED"
      );
    }

    return {
      url: uploadJson.secure_url as string,
      publicId: uploadJson.public_id as string,
      provider: "cloudinary",
    };
  }

  assertDiskKeepsFiles();
  const unique = `${safeFolder}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const filename = `${params.name ?? unique}.${params.ext}`;
  const diskDir = path.join(process.cwd(), "public", "uploads", safeTenant);
  await fs.mkdir(diskDir, { recursive: true });
  const arrayBuffer = await params.file.arrayBuffer();
  await fs.writeFile(path.join(diskDir, filename), Buffer.from(arrayBuffer));

  return {
    url: `/uploads/${safeTenant}/${filename}`,
    publicId: `local:${safeTenant}/${filename}`,
    provider: "local",
  };
}

/** Vercel throws away files written to its disk, so there a storage service is required. */
export function assertDiskKeepsFiles() {
  if (process.env.VERCEL) throw new AppError("File storage is not set up yet. Please contact support.", 503, "STORAGE_NOT_CONFIGURED");
}

/**
 * Deletes a previously uploaded tenant image (Cloudinary or local fallback).
 * Strictly scopes deletion to the caller's restaurantId. Never throws on missing files.
 */
export async function deleteTenantImage(params: {
  restaurantId: string;
  publicId?: string | null;
  url?: string | null;
}): Promise<{ deleted: boolean; provider?: "cloudinary" | "local" }> {
  const safeTenant = (params.restaurantId || "workspace").replace(
    /[^a-zA-Z0-9_-]/g,
    ""
  );
  const rawPublicId =
    params.publicId?.trim() ||
    (params.url ? extractCloudinaryPublicIdFromUrl(params.url) : null);

  // 1. Local upload cleanup
  if (
    (rawPublicId && rawPublicId.startsWith(`local:${safeTenant}/`)) ||
    (params.url && params.url.startsWith(`/uploads/${safeTenant}/`))
  ) {
    const relative = rawPublicId?.startsWith("local:")
      ? rawPublicId.slice("local:".length)
      : params.url!.slice("/uploads/".length);
    const uploadsRoot = path.resolve(process.cwd(), "public", "uploads", safeTenant);
    const targetPath = path.resolve(process.cwd(), "public", "uploads", relative);

    if (targetPath.startsWith(uploadsRoot + path.sep)) {
      try {
        await fs.unlink(targetPath);
        return { deleted: true, provider: "local" };
      } catch {
        return { deleted: false, provider: "local" };
      }
    }
    return { deleted: false };
  }

  // 2. Cloudinary asset cleanup (only if scoped to this tenant folder)
  const cfg = getCloudinaryConfig();
  if (
    cfg &&
    rawPublicId &&
    rawPublicId.startsWith(`tableos/${safeTenant}/`)
  ) {
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = `public_id=${rawPublicId}&timestamp=${timestamp}${cfg.apiSecret}`;
    const signature = crypto
      .createHash("sha1")
      .update(paramsToSign)
      .digest("hex");

    const body = new URLSearchParams({
      public_id: rawPublicId,
      api_key: cfg.apiKey,
      timestamp: String(timestamp),
      signature,
    });

    try {
      const res = await fetchOutside(
        "Image storage",
        `https://api.cloudinary.com/v1_1/${cfg.cloudName}/image/destroy`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body.toString(),
        }
      );
      const json = await res.json().catch(() => ({}));
      const ok = res.ok && (json?.result === "ok" || json?.result === "not found");
      if (!ok) {
        console.warn("[CLOUDINARY_DELETE_FAILED]", res.status, json);
      }
      return { deleted: ok, provider: "cloudinary" };
    } catch (error) {
      logError("CLOUDINARY_DELETE_ERROR", error);
      return { deleted: false, provider: "cloudinary" };
    }
  }

  return { deleted: false };
}
