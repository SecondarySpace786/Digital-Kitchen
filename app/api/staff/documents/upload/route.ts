import { fetchOutside } from "@/lib/outside";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { assertDiskKeepsFiles, getCloudinaryConfig } from "@/lib/cloudinary";
import {
  EMPLOYEE_DOCUMENT_CATEGORIES,
  type EmployeeDocument,
  type EmployeeDocumentCategory,
} from "@/lib/employee";
import { AppError, handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";

const MAX_BYTES = 4 * 1024 * 1024; // Vercel refuses requests above 4.5 MB

const ALLOWED_EXTENSIONS: Record<string, string[]> = {
  pdf: ["application/pdf"],
  doc: ["application/msword", "application/octet-stream"],
  docx: [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/zip",
    "application/octet-stream",
  ],
  png: ["image/png"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  webp: ["image/webp"],
};

function matchesMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 4) return false;
  if (ext === "pdf") return buf.subarray(0, 4).toString("ascii") === "%PDF";
  if (ext === "png")
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (ext === "jpg" || ext === "jpeg")
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === "webp")
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  if (ext === "doc")
    return buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
  if (ext === "docx")
    return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const formData = await request.formData();
    const file = formData.get("file");
    const rawCategory = String(formData.get("category") ?? "CV_RESUME");
    const rawLabel = String(formData.get("label") ?? "").trim().slice(0, 120);

    if (!(file instanceof File)) {
      throw new AppError("Please select a document file to upload.", 400);
    }

    if (file.size <= 0 || file.size > MAX_BYTES) {
      throw new AppError(
        "File size must be between 1 byte and 4 MB.",
        400,
        "INVALID_FILE_SIZE"
      );
    }

    const originalName = file.name.trim().slice(0, 200) || "document";
    const ext = originalName.split(".").pop()?.toLowerCase() ?? "";
    const allowedMimes = ALLOWED_EXTENSIONS[ext];
    if (!allowedMimes) {
      throw new AppError(
        "Unsupported file format. Upload PDF, DOC, DOCX, PNG, JPG, JPEG, or WebP.",
        400,
        "UNSUPPORTED_FORMAT"
      );
    }

    if (file.type && !allowedMimes.includes(file.type.toLowerCase())) {
      throw new AppError(
        "File MIME type does not match the file extension.",
        400,
        "MIME_MISMATCH"
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!matchesMagicBytes(buffer, ext)) {
      throw new AppError(
        "File content does not match the declared file type.",
        400,
        "INVALID_FILE_CONTENT"
      );
    }

    const category = (
      rawCategory in EMPLOYEE_DOCUMENT_CATEGORIES ? rawCategory : "OTHER"
    ) as EmployeeDocumentCategory;
    const safeTenant = session.restaurantId.replace(/[^a-zA-Z0-9_-]/g, "");
    const uniqueName = `doc-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;
    const cfg = getCloudinaryConfig();

    let publicId: string;
    let provider: "cloudinary" | "local";

    if (cfg) {
      const resourceType = ["png", "jpg", "jpeg", "webp"].includes(ext)
        ? "image"
        : "raw";
      const timestamp = Math.floor(Date.now() / 1000);
      const folder = `tableos/${safeTenant}/employee-docs`;
      const cloudPublicId = `${uniqueName}.${ext}`;
      const paramsToSign = `folder=${folder}&public_id=${cloudPublicId}&timestamp=${timestamp}&type=authenticated${cfg.apiSecret}`;
      const signature = crypto
        .createHash("sha1")
        .update(paramsToSign)
        .digest("hex");

      const cloudForm = new FormData();
      cloudForm.append("file", new Blob([buffer], { type: file.type }), originalName);
      cloudForm.append("api_key", cfg.apiKey);
      cloudForm.append("timestamp", String(timestamp));
      cloudForm.append("folder", folder);
      cloudForm.append("public_id", cloudPublicId);
      cloudForm.append("type", "authenticated");
      cloudForm.append("signature", signature);

      const uploadRes = await fetchOutside(
        "Document storage",
        `https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/upload`,
        { method: "POST", body: cloudForm },
        30_000
      );
      const uploadJson = await uploadRes.json().catch(() => ({}));
      if (!uploadRes.ok || !uploadJson?.public_id) {
        console.error("[CLOUDINARY_DOC_UPLOAD_ERROR]", uploadRes.status, uploadJson?.error?.message);
        throw new AppError(
          "The document could not be stored. Please try again.",
          502,
          "CLOUDINARY_UPLOAD_FAILED"
        );
      }

      publicId = uploadJson.public_id as string;
      provider = "cloudinary";
    } else {
      assertDiskKeepsFiles();
      const storageDir = path.join(
        process.cwd(),
        "storage",
        "employee-docs",
        safeTenant
      );
      await fs.mkdir(storageDir, { recursive: true });
      const filename = `${uniqueName}.${ext}`;
      await fs.writeFile(path.join(storageDir, filename), buffer);
      publicId = `local-doc:${safeTenant}/${filename}`;
      provider = "local";
    }

    const doc: EmployeeDocument = {
      id: crypto.randomUUID(),
      category,
      label: rawLabel || EMPLOYEE_DOCUMENT_CATEGORIES[category],
      originalName,
      mimeType: file.type || allowedMimes[0],
      ext,
      sizeBytes: file.size,
      uploadedAt: new Date().toISOString(),
      publicId,
      provider,
    };

    return NextResponse.json({ document: doc }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
