import type { NextRequest } from "next/server";
import { z } from "zod";
import { PARTS, TRANSFORMS, type Transform } from "@/lib/marketing/prompts";
import { ASPECT_RATIOS, factsSchema, imageModeSchema, languageSchema, type Language } from "@/lib/marketing/studio";
import { generateAutoPost, generateCaption, generateImage, transformText } from "@/services/marketing/ai.service";
import { marketingRoute } from "@/services/marketing/route";

export const maxDuration = 300;

const common = {
  requestId: z.string().uuid(),
  facts: factsSchema,
};

const schema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("caption"), ...common, language: languageSchema, avoid: z.string().max(600).optional() }),
  z.object({ mode: z.literal("auto_post"), ...common, language: languageSchema, styleId: z.string().max(40) }),
  z.object({
    mode: z.literal("transform"),
    ...common,
    language: languageSchema,
    text: z.string().max(2000),
    action: z.enum(TRANSFORMS),
    part: z.enum(PARTS).optional(),
  }),
  z.object({
    mode: z.literal("image"),
    ...common,
    imageMode: imageModeSchema,
    styleId: z.string().max(40),
    aspectRatio: z.enum(ASPECT_RATIOS),
    custom: z.string().max(600).optional(),
    variation: z.number().int().min(0).max(3).optional(),
    source: z.string().max(80).optional(),
    referenceUrl: z.string().max(8_000_000).nullable().optional(),
  }),
]);

export async function POST(request: NextRequest) {
  return marketingRoute(async (actor) => {
    const input = schema.parse(await request.json());
    switch (input.mode) {
      case "caption":
        return generateCaption(actor, { ...input, language: input.language as Language });
      case "auto_post":
        return generateAutoPost(actor, { ...input, language: input.language as Language });
      case "transform":
        return transformText(actor, { ...input, language: input.language as Language, action: input.action as Transform });
      case "image":
        return generateImage(actor, { ...input, mode: input.imageMode });
    }
  });
}
