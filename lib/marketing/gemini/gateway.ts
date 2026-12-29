import "server-only";
import { GoogleGenAI } from "@google/genai";
import type { AspectRatio } from "@/lib/marketing/studio";
import { classifyGeminiError, errorText, GeminiError } from "./errors";

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface InlineImage {
  data: string;
  mimeType: string;
  /** Set when the image is already stored and needs no upload. */
  url?: string;
}

export interface TextRequest {
  model: string;
  prompt: string;
  /** JSON schema the reply must follow. */
  schema?: Record<string, unknown>;
  timeoutMs?: number;
}

export interface ImageRequest {
  model: string;
  prompt: string;
  aspectRatio: AspectRatio;
  reference?: InlineImage | null;
}

export interface GeminiGateway {
  generateText(request: TextRequest): Promise<{ text: string; usage: TokenUsage }>;
  generateImage(request: ImageRequest): Promise<{ image: InlineImage; usage: TokenUsage }>;
  /** Free metadata calls. */
  getModel(model: string): Promise<void>;
  listModels(): Promise<string[]>;
}

/** The part of the SDK client used here, so tests can stand in for it. */
export type GenAiClient = Pick<GoogleGenAI, "interactions" | "models">;

type Interaction = Awaited<ReturnType<GoogleGenAI["interactions"]["create"]>> & {
  output_image?: { data?: string; mime_type?: string };
  output_text?: string;
  status?: string;
  steps?: Array<{ type: string; content?: Array<{ type: string; data?: string; mime_type?: string; text?: string }> }>;
  usage?: { total_input_tokens?: number; total_output_tokens?: number; total_thought_tokens?: number };
};

const outputs = (reply: Interaction) =>
  (reply.steps ?? []).filter((step) => step.type === "model_output").flatMap((step) => step.content ?? []);

const usageOf = (reply: Interaction): TokenUsage => ({
  inputTokens: reply.usage?.total_input_tokens ?? 0,
  outputTokens: (reply.usage?.total_output_tokens ?? 0) + (reply.usage?.total_thought_tokens ?? 0),
});

const guard = async <T>(call: () => Promise<T>): Promise<T> => {
  try {
    return await call();
  } catch (error) {
    const classified = classifyGeminiError(error);
    // Google's replies never repeat the key; it is masked anyway in case a proxy does.
    console.error("[GEMINI]", classified.code, errorText(error).replace(/AIza[\w-]+/g, "***").slice(0, 600));
    throw classified;
  }
};

export function createGeminiGateway(apiKey: string, client?: GenAiClient): GeminiGateway {
  if (!apiKey && !client) throw new GeminiError("NOT_CONFIGURED");
  const ai = client ?? new GoogleGenAI({ apiKey });

  return {
    generateText: ({ model, prompt, schema, timeoutMs = 45_000 }) =>
      guard(async () => {
        const reply = (await ai.interactions.create(
          {
            model,
            input: prompt,
            store: false,
            // Ad copy needs no long reasoning, and deep thinking makes it time out.
            generation_config: { thinking_level: "low" },
            ...(schema && { response_format: { type: "text" as const, mime_type: "application/json" as const, schema } }),
          },
          { maxRetries: 0, timeout: timeoutMs },
        )) as Interaction;
        const text = (reply.output_text ?? outputs(reply).map((part) => part.text ?? "").join("")).trim();
        if (!text) throw new GeminiError("EMPTY_RESPONSE");
        return { text, usage: usageOf(reply) };
      }),

    generateImage: ({ model, prompt, aspectRatio, reference }) =>
      guard(async () => {
        const reply = (await ai.interactions.create(
          {
            model,
            input: reference
              ? [
                  { type: "image" as const, data: reference.data, mime_type: reference.mimeType as "image/jpeg" },
                  { type: "text" as const, text: prompt },
                ]
              : prompt,
            response_format: { type: "image", mime_type: "image/jpeg", aspect_ratio: aspectRatio, image_size: "1K" },
            store: false,
          },
          // An automatic retry could be billed twice.
          { maxRetries: 0, timeout: 180_000 },
        )) as Interaction;
        const output = reply.output_image?.data ? reply.output_image : outputs(reply).findLast((part) => part.type === "image");
        if (!output?.data) throw new GeminiError("EMPTY_RESPONSE", "Gemini finished without returning an image. Try a different prompt.");
        return { image: { data: output.data, mimeType: output.mime_type || "image/jpeg" }, usage: usageOf(reply) };
      }),

    getModel: (model) =>
      guard(async () => {
        await ai.models.get({ model });
      }),

    listModels: () =>
      guard(async () => {
        const names: string[] = [];
        for await (const model of await ai.models.list({ config: { pageSize: 100 } })) {
          if (model.name) names.push(model.name.replace(/^models\//, ""));
        }
        return names;
      }),
  };
}
