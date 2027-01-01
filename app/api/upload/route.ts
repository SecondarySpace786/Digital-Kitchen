import { inBackground } from "@/lib/background";
import { NextRequest, NextResponse } from "next/server";
import { deleteTenantImage, uploadTenantImage } from "@/lib/cloudinary";
import { AppError, handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";

const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

// Vercel refuses requests above 4.5 MB, so the limit stays below it.
const MAX_FILE_BYTES = 4 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const formData = await request.formData();
    const file = formData.get("file");
    const folder = String(formData.get("folder") ?? "general");
    const previousPublicId = formData.get("previousPublicId");
    const previousUrl = formData.get("previousUrl");

    if (!(file instanceof File)) {
      throw new AppError("Please select an image file to upload.", 400);
    }

    const ext = ALLOWED_MIME_EXT[file.type];
    if (!ext) {
      throw new AppError(
        "Only JPG, PNG, WebP, and GIF images are allowed.",
        400,
        "INVALID_FILE_TYPE"
      );
    }

    if (file.size > MAX_FILE_BYTES) {
      throw new AppError(
        "Image file size must be 4 MB or smaller.",
        400,
        "FILE_TOO_LARGE"
      );
    }

    const uploaded = await uploadTenantImage({
      file,
      ext,
      restaurantId: session.restaurantId,
      folder,
    });

    // Best-effort cleanup of replaced asset
    if (
      (typeof previousPublicId === "string" && previousPublicId.trim()) ||
      (typeof previousUrl === "string" && previousUrl.trim())
    ) {
      inBackground("OLD_IMAGE", () => deleteTenantImage({
        restaurantId: session.restaurantId,
        publicId: typeof previousPublicId === "string" ? previousPublicId : null,
        url: typeof previousUrl === "string" ? previousUrl : null,
      }));
    }

    return NextResponse.json(uploaded);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = (await request.json().catch(() => ({}))) as {
      publicId?: string | null;
      url?: string | null;
    };

    const result = await deleteTenantImage({
      restaurantId: session.restaurantId,
      publicId: body.publicId ?? null,
      url: body.url ?? null,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
