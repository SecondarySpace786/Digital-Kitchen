import "server-only";
import { z } from "zod";
import { classifyGeminiError, GeminiError } from "@/lib/marketing/gemini/errors";
import type { GeminiGateway, TokenUsage } from "@/lib/marketing/gemini/gateway";
import { writeText } from "@/lib/marketing/gemini/text";
import { loadReferenceImage } from "@/lib/marketing/image-source";
import { storeGeneratedImage } from "@/lib/marketing/image-store";
import {
  autoPostJsonSchema, buildAutoPostPrompt, buildCaptionPrompt, buildImagePrompt, buildTransformPrompt,
  captionJsonSchema, findUnverifiedNumbers, inRequestedScript, textJsonSchema, textSchema, type Part, type Transform,
} from "@/lib/marketing/prompts";
import {
  captionPackSchema, IMAGE_MODES, type AspectRatio, type ImageMode, type Language, type ProductFacts,
  type StudioCaption, type StudioImage,
} from "@/lib/marketing/studio";
import { DESIGN_STYLES } from "@/lib/marketing/templates";
import { prisma } from "@/lib/prisma";
import { marketingContext, type MarketingActor } from "./context";
import { noteOutcome } from "./status.service";
import { completeRequest, failRequest, reserveRequest, type RequestKind } from "./usage.service";

const styleHint = (styleId: string) => (DESIGN_STYLES.find((s) => s.id === styleId) ?? DESIGN_STYLES[0]).promptHint;

interface Call<T> {
  value: T;
  usage: TokenUsage;
  images: number;
  /** Set when a different model than the configured one answered. */
  model?: string;
}

/** Runs one Gemini request with limits, history and status kept up to date. */
export async function tracked<T>(
  actor: MarketingActor,
  requestId: string,
  kind: RequestKind,
  call: (provider: GeminiGateway, model: string, simulated: boolean) => Promise<Call<T>>,
) {
  const { config, simulated, gateway, imagesEnabled } = await marketingContext(actor.restaurantId);
  if (kind === "image" && !imagesEnabled) throw new GeminiError("IMAGES_DISABLED");
  const capability = kind === "image" ? "image" : "text";
  const model = kind === "image" ? config.imageModel : config.textModel;
  if (!simulated && !config.apiKey) throw new GeminiError("NOT_CONFIGURED");

  const request = await reserveRequest(actor, { requestId, kind, model, simulated });
  let result: Call<T>;
  try {
    result = await call(gateway(), model, simulated);
  } catch (error) {
    const code = (error as { code?: string }).code ?? classifyGeminiError(error).code;
    await failRequest(request.id, code);
    if (error instanceof GeminiError) await noteOutcome(actor.restaurantId, capability, model, error);
    throw error;
  }
  const answered = result.model ?? model;
  const estimatedCostUsd = await completeRequest(request.id, { usage: result.usage, images: result.images, model: answered, simulated });
  await noteOutcome(actor.restaurantId, capability, model, undefined, answered === model ? undefined : answered);
  return { value: result.value, model: answered, simulated, estimatedCostUsd };
}

export function parseReply<T>(text: string, schema: z.ZodType<T>): T {
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    throw new GeminiError("EMPTY_RESPONSE", "Gemini returned copy in an unexpected shape. Try again.");
  }
}

/** Copy in the wrong language is a failed request, not a result. */
function requireScript(text: string, language: Language) {
  if (!inRequestedScript(text, language)) {
    throw new GeminiError("EMPTY_RESPONSE", "Gemini did not reply in Urdu this time. Try again.");
  }
}

export async function generateCaption(
  actor: MarketingActor,
  input: { requestId: string; facts: ProductFacts; language: Language; avoid?: string },
): Promise<StudioCaption> {
  const { value, model, simulated } = await tracked(actor, input.requestId, "caption", async (provider, model) => {
    const prompt = buildCaptionPrompt(input.facts, input.language, { avoid: input.avoid });
    const reply = await writeText(provider, model, { prompt, schema: captionJsonSchema(input.language) });
    const pack = parseReply(reply.text, captionPackSchema);
    requireScript(pack.instagram, input.language);
    return { value: pack, usage: reply.usage, images: 0, model: reply.model };
  });
  return { pack: value, model, simulated, unverified: findUnverifiedNumbers(value, input.facts) };
}

/** Caption pack plus the art direction the image step of "Generate AI Post" uses. */
export async function generateAutoPost(
  actor: MarketingActor,
  input: { requestId: string; facts: ProductFacts; language: Language; styleId: string },
) {
  const schema = captionPackSchema.extend({ visualDirection: z.string() });
  const { value, model, simulated } = await tracked(actor, input.requestId, "auto_post", async (provider, model) => {
    const prompt = buildAutoPostPrompt(input.facts, input.language, styleHint(input.styleId));
    const reply = await writeText(provider, model, { prompt, schema: autoPostJsonSchema(input.language) });
    const post = parseReply(reply.text, schema);
    requireScript(post.instagram, input.language);
    return { value: post, usage: reply.usage, images: 0, model: reply.model };
  });
  const { visualDirection, ...pack } = value;
  return { pack, visualDirection, model, simulated, unverified: findUnverifiedNumbers(pack, input.facts) };
}

export async function transformText(
  actor: MarketingActor,
  input: { requestId: string; text: string; action: Transform; facts: ProductFacts; language: Language; part?: Part },
) {
  const { value, model, simulated } = await tracked(actor, input.requestId, "transform", async (provider, model) => {
    const prompt = buildTransformPrompt(input.text, input.action, input.facts, input.language, input.part);
    // Hashtags stay in Latin letters, so they get no script note and no script check.
    const isProse = input.part !== "hashtags";
    const reply = await writeText(provider, model, { prompt, schema: textJsonSchema(isProse ? input.language : "english") });
    const { text } = parseReply(reply.text, textSchema);
    if (isProse) requireScript(text, input.language);
    return { value: text, usage: reply.usage, images: 0, model: reply.model };
  });
  return { text: value, model, simulated, unverified: findUnverifiedNumbers(value, input.facts) };
}

/** The menu photo of "item:<id>" or "combo:<id>", read from the database. */
async function menuPhoto(restaurantId: string, source: string) {
  const [type, id] = source.split(":");
  const where = { id, restaurantId };
  const select = { imageUrl: true };
  if (type === "item" && id) return (await prisma.menuItem.findFirst({ where, select }))?.imageUrl ?? null;
  if (type === "combo" && id) return (await prisma.comboDeal.findFirst({ where, select }))?.imageUrl ?? null;
  return null;
}

export async function generateImage(
  actor: MarketingActor,
  input: {
    requestId: string;
    facts: ProductFacts;
    mode: ImageMode;
    styleId: string;
    aspectRatio: AspectRatio;
    custom?: string;
    variation?: number;
    source?: string;
    referenceUrl?: string | null;
  },
): Promise<StudioImage> {
  const mode = IMAGE_MODES.find((m) => m.id === input.mode)!;
  const { value, model, simulated, estimatedCostUsd } = await tracked(actor, input.requestId, "image", async (provider, model, simulated) => {
    const menu = await menuPhoto(actor.restaurantId, input.source ?? "");
    // A background must not copy the dish, so it gets no reference.
    const chosen = input.mode === "background" ? null : (input.referenceUrl ?? menu);
    // Placeholder artwork (SVG) is not a photo of the dish.
    const url = chosen?.endsWith(".svg") ? null : chosen;
    if (!url && mode.needsPhoto && !simulated) {
      throw new GeminiError("BAD_REQUEST", `"${mode.label}" needs a photo. Add one to the dish or upload a reference.`);
    }
    // The simulated provider never looks at the photo.
    const reference = url && !simulated ? await loadReferenceImage(url, actor.restaurantId, menu) : null;
    const prompt = buildImagePrompt({
      mode: input.mode, facts: input.facts, styleHint: styleHint(input.styleId), custom: input.custom, variation: input.variation,
    });
    const reply = await provider.generateImage({ model, prompt, aspectRatio: input.aspectRatio, reference });
    const stored = await storeGeneratedImage(reply.image, actor.restaurantId);
    return { value: stored, usage: reply.usage, images: 1 };
  });
  return { imageUrl: value.url, warning: value.warning, model, simulated, estimatedCostUsd };
}
