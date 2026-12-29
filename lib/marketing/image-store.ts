import "server-only";
import { uploadTenantImage } from "@/lib/cloudinary";
import type { InlineImage } from "./gemini/gateway";

export async function storeGeneratedImage(image: InlineImage, restaurantId: string): Promise<{ url: string; warning?: string }> {
  if (image.url) return { url: image.url };
  const ext = image.mimeType === "image/png" ? "png" : image.mimeType === "image/webp" ? "webp" : "jpg";
  const file = new File([Buffer.from(image.data, "base64")], `ai-ad.${ext}`, { type: image.mimeType });
  try {
    const uploaded = await uploadTenantImage({ file, ext, restaurantId, folder: "marketing-ai" });
    return { url: uploaded.url };
  } catch (error) {
    // The image is already paid for, so hand it to the browser and store it when the design is saved.
    console.error("[MARKETING_UPLOAD_FAILED]", error instanceof Error ? error.message : error);
    return {
      url: `data:${image.mimeType};base64,${image.data}`,
      warning: "Image storage failed. Save the design to try the upload again.",
    };
  }
}
