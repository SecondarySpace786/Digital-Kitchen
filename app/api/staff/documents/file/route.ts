import { fetchOutside } from "@/lib/outside";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getCloudinaryConfig } from "@/lib/cloudinary";
import { AppError, ForbiddenError, handleApiError, NotFoundError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

function assertTenantOwnsPublicId(publicId: string, restaurantId: string) {
  const safeTenant = restaurantId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (publicId.includes("..")) {
    throw new ForbiddenError("Invalid document identifier.");
  }
  if (publicId.startsWith("local-doc:")) {
    if (!publicId.startsWith(`local-doc:${safeTenant}/`)) {
      throw new ForbiddenError("You do not have access to this document.");
    }
    return { provider: "local" as const, safeTenant };
  }
  if (!publicId.startsWith(`tableos/${safeTenant}/employee-docs/`)) {
    throw new ForbiddenError("You do not have access to this document.");
  }
  return { provider: "cloudinary" as const, safeTenant };
}

function buildCloudinarySignedDownloadUrl(
  cfg: { cloudName: string; apiKey: string; apiSecret: string },
  publicId: string,
  ext: string
) {
  const isImage = ["png", "jpg", "jpeg", "webp"].includes(ext);
  const resourceType = isImage ? "image" : "raw";
  const timestamp = Math.floor(Date.now() / 1000);
  const expiresAt = timestamp + 120; // 2 min short-lived

  // Cloudinary private_download_url signs parameters sorted alphabetically,
  // excluding api_key, signature, and resource_type.
  const signedEntries: Array<[string, string]> = [
    ["expires_at", String(expiresAt)],
    ["public_id", publicId],
    ["timestamp", String(timestamp)],
    ["type", "authenticated"],
  ];
  const paramsToSign =
    signedEntries.map(([k, v]) => `${k}=${v}`).join("&") + cfg.apiSecret;
  const signature = crypto
    .createHash("sha1")
    .update(paramsToSign)
    .digest("hex");

  const qs = new URLSearchParams({
    api_key: cfg.apiKey,
    expires_at: String(expiresAt),
    public_id: publicId,
    timestamp: String(timestamp),
    type: "authenticated",
    signature,
  });

  return `https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/download?${qs.toString()}`;
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { searchParams } = new URL(request.url);
    const publicId = searchParams.get("publicId")?.trim() ?? "";
    const filename = (searchParams.get("name")?.trim() || "document").replace(
      /["\r\n]/g,
      ""
    );
    const mode = searchParams.get("mode") === "inline" ? "inline" : "attachment";

    if (!publicId) {
      throw new AppError("Document publicId is required.", 400);
    }

    const { provider, safeTenant } = assertTenantOwnsPublicId(
      publicId,
      session.restaurantId
    );
    const ext = filename.split(".").pop()?.toLowerCase() || publicId.split(".").pop()?.toLowerCase() || "pdf";
    // The stored file decides its type; the name in the address could claim anything.
    const storedExt = publicId.split(".").pop()?.toLowerCase() ?? "";
    const contentType = MIME_BY_EXT[storedExt in MIME_BY_EXT ? storedExt : ext] ?? "application/octet-stream";

    if (provider === "local") {
      const relative = publicId.replace(`local-doc:${safeTenant}/`, "");
      const filePath = path.join(
        process.cwd(),
        "storage",
        "employee-docs",
        safeTenant,
        path.basename(relative)
      );
      const data = await fs.readFile(filePath).catch(() => null);
      if (!data) {
        throw new NotFoundError("Document file not found.");
      }
      return new NextResponse(data, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Content-Disposition": `${mode}; filename="${filename}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    const cfg = getCloudinaryConfig();
    if (!cfg) {
      throw new AppError("Cloudinary is not configured.", 503);
    }
    const signedUrl = buildCloudinarySignedDownloadUrl(cfg, publicId, ext);
    const remote = await fetchOutside("Document storage", signedUrl, {}, 30_000);
    if (!remote.ok) {
      const errText = await remote.text().catch(() => "");
      console.error(
        "[CLOUDINARY_DOC_DOWNLOAD_ERROR]",
        remote.status,
        publicId,
        errText.slice(0, 300)
      );
      throw new NotFoundError("Could not retrieve document from storage.");
    }
    const data = await remote.arrayBuffer();
    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${mode}; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { searchParams } = new URL(request.url);
    const publicId = searchParams.get("publicId")?.trim() ?? "";

    if (!publicId) {
      throw new AppError("Document publicId is required.", 400);
    }

    const { provider, safeTenant } = assertTenantOwnsPublicId(
      publicId,
      session.restaurantId
    );

    if (provider === "local") {
      const relative = publicId.replace(`local-doc:${safeTenant}/`, "");
      const filePath = path.join(
        process.cwd(),
        "storage",
        "employee-docs",
        safeTenant,
        path.basename(relative)
      );
      await fs.unlink(filePath).catch(() => {});
      return NextResponse.json({ deleted: true });
    }

    const cfg = getCloudinaryConfig();
    if (cfg) {
      const ext = publicId.split(".").pop()?.toLowerCase() ?? "";
      const resourceType = ["png", "jpg", "jpeg", "webp"].includes(ext)
        ? "image"
        : "raw";
      const timestamp = Math.floor(Date.now() / 1000);
      const paramsToSign = `public_id=${publicId}&timestamp=${timestamp}&type=authenticated${cfg.apiSecret}`;
      const signature = crypto
        .createHash("sha1")
        .update(paramsToSign)
        .digest("hex");

      const form = new FormData();
      form.append("public_id", publicId);
      form.append("type", "authenticated");
      form.append("api_key", cfg.apiKey);
      form.append("timestamp", String(timestamp));
      form.append("signature", signature);
      await fetchOutside(
        "Document storage",
        `https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/destroy`,
        { method: "POST", body: form }
      ).catch(() => {});
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
