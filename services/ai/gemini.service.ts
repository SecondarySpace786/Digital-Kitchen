import "server-only";
import { randomUUID } from "node:crypto";
import { explainPrompt, interpretPrompt, interpretSchema, readInterpretation } from "@/lib/ai/gemini";
import type { Ask } from "@/lib/ai/ask";
import type { AiSettingsData } from "@/lib/ai/settings";
import { TOPIC_IDS, topicOf } from "@/lib/ai/topics";
import { can } from "@/lib/access";
import { isDemoRestaurant } from "@/lib/demo/sandbox";
import { localDay } from "@/lib/finance/period";
import { getGeminiConfig } from "@/lib/marketing/gemini/config";
import { GeminiError } from "@/lib/marketing/gemini/errors";
import { FAST_TEXT_MODEL } from "@/lib/marketing/gemini/text";
import { assertSharedLimit } from "@/lib/rate-limit";
import type { GeminiGateway } from "@/lib/marketing/gemini/gateway";
import { tracked } from "@/services/marketing/ai.service";
import type { Asking } from "./context";

const DAY_MS = 86_400_000;

/** Whether Gemini could be asked at all. Says nothing about whether it works; the settings page shows that. */
export async function geminiAvailable(restaurantId: string) {
  return !!getGeminiConfig().apiKey || (await isDemoRestaurant(restaurantId));
}

async function underLimit({ actor }: Asking, { dailyGemini }: AiSettingsData) {
  if (!dailyGemini) throw new GeminiError("RATE_LIMITED", "Gemini is set to zero requests a day in the assistant settings.");
  await assertSharedLimit(`assistant-gemini:${actor.restaurantId}`, dailyGemini, DAY_MS);
}

/** One more try on the fast model, and only when the first one was busy. Other failures would repeat. */
async function withBackup<T>(model: string, call: (model: string) => Promise<T>): Promise<T & { model: string }> {
  try {
    return { ...(await call(model)), model };
  } catch (error) {
    const busy = error instanceof GeminiError && ["TEMPORARILY_UNAVAILABLE", "RATE_LIMITED"].includes(error.code);
    if (!busy || model === FAST_TEXT_MODEL) throw error;
    return { ...(await call(FAST_TEXT_MODEL)), model: FAST_TEXT_MODEL };
  }
}

/** Asks Gemini which topic a question is about. Sends the masked question and the topics this person may open. */
export async function interpret(asking: Asking, settings: AiSettingsData, question: string, signal?: AbortSignal): Promise<{ ask: Ask | null; simulated: boolean }> {
  await underLimit(asking, settings);
  const { actor, now, profile, language } = asking;
  const topics = TOPIC_IDS.filter((t) => can(actor, ...topicOf(t).any) && (t !== "branches" || asking.organization));
  const prompt = interpretPrompt(question, topics, localDay(now, profile.timezone));
  const { value, simulated } = await tracked(actor, randomUUID(), "assistant", async (provider: GeminiGateway, model) => {
    const reply = await withBackup(model, (m) => provider.generateText({ model: m, prompt, schema: interpretSchema(topics), timeoutMs: 9_000, signal, maxOutputTokens: 1_000 }));
    let ask: Ask | null;
    try { ask = readInterpretation(reply.text, language); } catch { throw new GeminiError("EMPTY_RESPONSE"); }
    return { value: ask, usage: reply.usage, images: 0, model: reply.model };
  });
  return { ask: value, simulated };
}

/** Streams a short explanation of totals the owner agreed to share. */
export async function explain(asking: Asking, settings: AiSettingsData, facts: string, onText: (piece: string) => void, signal?: AbortSignal) {
  await underLimit(asking, settings);
  const { value, simulated } = await tracked(asking.actor, randomUUID(), "assistant_explain", async (provider, model) => {
    const reply = await provider.streamText({ model, prompt: explainPrompt(facts, asking.language), signal, maxOutputTokens: 1_500 }, onText);
    return { value: reply.text, usage: reply.usage, images: 0 };
  });
  return { text: value, simulated };
}
