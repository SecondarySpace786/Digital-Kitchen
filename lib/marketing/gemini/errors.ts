export const ERROR_STATUS = {
  NOT_CONFIGURED: 400,
  INVALID_API_KEY: 401,
  MODEL_UNAVAILABLE: 400,
  BILLING_REQUIRED: 402,
  QUOTA_EXCEEDED: 429,
  RATE_LIMITED: 429,
  TEMPORARILY_UNAVAILABLE: 503,
  CONNECTION_FAILED: 502,
  BLOCKED: 422,
  EMPTY_RESPONSE: 502,
  BAD_REQUEST: 400,
  IMAGES_DISABLED: 403,
} as const;

export type GeminiErrorCode = keyof typeof ERROR_STATUS;

const MESSAGES: Record<GeminiErrorCode, string> = {
  NOT_CONFIGURED: "GEMINI_API_KEY is not set on the server.",
  INVALID_API_KEY: "Google rejected the Gemini API key, or the key lacks permission.",
  MODEL_UNAVAILABLE: "The configured Gemini model is not available to this API key.",
  BILLING_REQUIRED: "This Gemini model needs a paid plan. Enable billing for the key's project in Google AI Studio.",
  QUOTA_EXCEEDED: "The Gemini quota or spend limit for this project is used up.",
  RATE_LIMITED: "Too many Gemini requests. Wait a minute and try again.",
  TEMPORARILY_UNAVAILABLE: "Gemini is busy or did not reply in time. Try again shortly.",
  CONNECTION_FAILED: "Could not reach the Gemini API.",
  BLOCKED: "Gemini declined this request under its safety rules. Change the prompt or photo.",
  EMPTY_RESPONSE: "Gemini returned no usable result.",
  BAD_REQUEST: "Gemini could not process this request.",
  IMAGES_DISABLED: "AI image generation is turned off. Captions and the poster editor still work.",
};

export class GeminiError extends Error {
  readonly status: number;

  constructor(public readonly code: GeminiErrorCode, message = MESSAGES[code]) {
    super(message);
    this.name = "GeminiError";
    this.status = ERROR_STATUS[code];
  }
}

function codeFor(status: number, text: string): GeminiErrorCode {
  if (/api[_ ]key[_ ](not valid|invalid|expired)|invalid api key|unauthenticated/.test(text) || status === 401) return "INVALID_API_KEY";
  if (status === 404 || /not found for api version|is not supported for|model.{0,60}not found/.test(text)) return "MODEL_UNAVAILABLE";
  // The ordinary 429 text also says "check your plan and billing", so match only explicit billing signals.
  if (status === 402 || /limit: 0\b|billing (account|not|is not|disabled)|enable billing|failed_precondition|paid (plan|tier) (only|required)/.test(text)) return "BILLING_REQUIRED";
  if (status === 403 || /permission_denied/.test(text)) return "INVALID_API_KEY";
  if (status === 429 || /resource_exhausted|quota|rate limit/.test(text)) {
    return /per ?day|perday|daily|spend|exceeded your current quota/.test(text) ? "QUOTA_EXCEEDED" : "RATE_LIMITED";
  }
  if (status >= 500) return "TEMPORARILY_UNAVAILABLE";
  if (/request timed out|aborted due to timeout|connectiontimeouterror/.test(text)) return "TEMPORARILY_UNAVAILABLE";
  if (/fetch failed|econn|enotfound|etimedout|timed? ?out|network|connection error|aborted/.test(text)) return "CONNECTION_FAILED";
  if (/safety|blocked|prohibited/.test(text)) return "BLOCKED";
  return "BAD_REQUEST";
}

/** The interactions client keeps Google's explanation in `body`, not in `message`. */
export function errorText(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const { body } = error as { body?: unknown };
  return `${error.name} ${error.message} ${typeof body === "string" ? body : ""}`;
}

/** Maps any SDK or network failure to a code with a message safe to show. */
export function classifyGeminiError(error: unknown): GeminiError {
  if (error instanceof GeminiError) return error;
  const status = Number((error as { status?: unknown })?.status) || 0;
  return new GeminiError(codeFor(status, errorText(error).toLowerCase()));
}
