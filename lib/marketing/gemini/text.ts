import type { GeminiError, GeminiErrorCode } from "./errors";
import type { GeminiGateway, TextRequest } from "./gateway";

export const FAST_TEXT_MODEL = "gemini-3.5-flash-lite";
const BACKUP_TEXT_MODEL = "gemini-3.1-flash-lite";

/** Failures another model can get past. Key and configuration errors are reported at once. */
const RETRYABLE: GeminiErrorCode[] = ["TEMPORARILY_UNAVAILABLE", "RATE_LIMITED", "QUOTA_EXCEEDED", "CONNECTION_FAILED"];

/** Asks the configured model, then the fast Gemini models while they are the ones failing. */
export async function writeText(provider: GeminiGateway, model: string, request: Pick<TextRequest, "prompt" | "schema">) {
  const [first, ...rest] = [...new Set([model, FAST_TEXT_MODEL, BACKUP_TEXT_MODEL])];
  const ask = async (target: string, timeoutMs: number) => ({
    ...(await provider.generateText({ ...request, model: target, timeoutMs })),
    model: target,
  });

  let attempt = ask(first, 20_000);
  for (const next of rest) {
    attempt = attempt.catch((error: GeminiError) => {
      if (!RETRYABLE.includes(error.code)) throw error;
      return ask(next, 30_000);
    });
  }
  return attempt;
}
