import { z } from "zod";
import { askSchema } from "@/lib/ai/ask";
import type { Answer } from "@/lib/ai/answer";
import { AppError } from "@/lib/errors";
import { GeminiCancelled } from "@/lib/marketing/gemini/gateway";
import { GeminiError } from "@/lib/marketing/gemini/errors";
import { assertSharedLimit } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { getSiteUrl } from "@/lib/seo/site";
import { requireApiPermission } from "@/lib/tenant";
import { answerQuestion, explainAnswer } from "@/services/ai/assistant.service";
import { keepsHistory, remember } from "@/services/ai/conversations.service";
import { requireSwitchedOn, settingsOf } from "@/services/ai/settings.service";

export const maxDuration = 60;

const body = z.object({
  question: z.string().trim().min(1, "Write a question.").max(500, "Keep the question under 500 characters."),
  /** What the last answer was about. It is checked like any other input and grants nothing. */
  previous: askSchema.nullish().catch(null),
  conversationId: z.string().max(60).nullish(),
  /** The saved answer that a retry replaces. */
  replaces: z.string().max(60).nullish(),
  path: z.string().max(200).default("/dashboard"),
  /** Ask Gemini to comment on the previous answer instead of asking something new. */
  explain: z.boolean().default(false),
});

const readable = (error: unknown) => (error instanceof AppError || error instanceof GeminiError ? error.message : "The answer could not be prepared. Your data is safe. Try again.");

/** Answers as lines of JSON: pieces of text while Gemini writes, then the finished answer. */
export const POST = route(async (request) => {
  const session = await requireApiPermission("ai.use");
  await Promise.all([requireSwitchedOn(session.restaurantId), assertSharedLimit(`assistant:${session.userId}`, 30, 60_000)]);
  const input = body.parse(await request.json());
  const settings = await settingsOf(session.restaurantId);
  const stop = new AbortController();
  request.signal.addEventListener("abort", () => stop.abort(), { once: true });
  const encoder = new TextEncoder();
  const started = performance.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: object) => { if (!stop.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)); };
      try {
        const answer: Answer = input.explain && input.previous
          ? await explainAnswer(session, settings, input.previous, getSiteUrl(), (piece) => send({ type: "text", piece }), stop.signal)
          : await answerQuestion(session, settings, input, getSiteUrl(), stop.signal);
        send({ type: "answer", answer });
        // Losing the history must never cost the person their answer.
        const saved = !stop.signal.aborted && settings.retentionDays && (await keepsHistory(session))
          ? await remember(session, { conversationId: input.conversationId ?? undefined, replaces: input.replaces ?? undefined, question: input.question, answer, durationMs: performance.now() - started }).catch((error) => { console.error("[AI_HISTORY]", error); return null; })
          : null;
        send({ type: "done", ...saved });
      } catch (error) {
        if (!(error instanceof GeminiCancelled) && !stop.signal.aborted) {
          if (!(error instanceof AppError) && !(error instanceof GeminiError)) console.error("[AI_ASSISTANT]", error);
          send({ type: "error", message: readable(error) });
        }
      }
      if (!stop.signal.aborted) controller.close();
    },
    cancel: () => stop.abort(),
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
});
