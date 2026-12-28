import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AppError, handleApiError } from "@/lib/errors";
import {
  generateMarketingCaption,
  generateMarketingImage,
} from "@/lib/marketing/providers";
import { requireTenantApiSession } from "@/lib/tenant";

const schema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("caption"),
    provider: z.enum(["auto", "openai", "gemini"]).default("auto"),
    language: z.enum(["english", "roman_urdu", "urdu"]).default("english"),
    restaurantName: z.string().min(1).max(120),
    productName: z.string().min(1).max(120),
    priceText: z.string().min(1).max(40),
    description: z.string().max(400).optional(),
    discountBadge: z.string().max(40).optional(),
    contactPhone: z.string().max(40).optional(),
    orderUrl: z.string().max(250).optional(),
  }),
  z.object({
    mode: z.literal("image"),
    provider: z.enum(["auto", "openai", "gemini"]).default("auto"),
    prompt: z.string().min(5).max(800),
    size: z.enum(["1024x1024", "1024x1536", "1536x1024"]).optional(),
  }),
]);

export async function POST(request: NextRequest) {
  await connection();
  try {
    await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const parsed = schema.parse(body);

    if (parsed.mode === "caption") {
      const result = await generateMarketingCaption(parsed);
      return NextResponse.json(result);
    }

    try {
      const image = await generateMarketingImage({
        provider: parsed.provider,
        prompt: parsed.prompt,
        size: parsed.size,
      });
      return NextResponse.json(image);
    } catch (error) {
      throw new AppError(
        error instanceof Error ? error.message : "AI image generation failed.",
        400,
        "AI_PROVIDER_ERROR"
      );
    }
  } catch (error) {
    return handleApiError(error);
  }
}
