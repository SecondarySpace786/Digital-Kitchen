/** Paid-tier list prices from ai.google.dev/gemini-api/docs/pricing, checked December 2026. */
export const PRICES_CHECKED = "December 2026";

/** USD per generated 1K image. */
const IMAGE_PRICE: Record<string, number> = {
  "gemini-nano-banana-3": 0.0336,
  "gemini-nano-banana-2.1": 0.0336,
  "gemini-3.1-flash-lite-image": 0.0336,
  "gemini-3.1-flash-image": 0.067,
  "gemini-3-pro-image": 0.134,
};

/** USD per million input and output tokens. */
function textPrice(model: string, at: Date): [number, number] | undefined {
  if (model === "gemini-3.8-flash" || model === "gemini-3.6-flash") {
    return at < new Date("2027-01-01T00:00:00Z") ? [0.75, 3.75] : [1.5, 7.5];
  }
  if (model === "gemini-3.5-flash-lite") return [0.3, 2.5];
  if (model === "gemini-3.1-flash-lite") return [0.25, 1.5];
  return undefined;
}

export const imagePrice = (model: string): number | null => IMAGE_PRICE[model] ?? null;

/** Null when no verified price is known for the model. */
export function estimateCost(
  model: string,
  usage: { inputTokens: number; outputTokens: number; images: number },
  at = new Date(),
): number | null {
  if (usage.images) return IMAGE_PRICE[model] === undefined ? null : IMAGE_PRICE[model] * usage.images;
  const price = textPrice(model, at);
  return price ? (usage.inputTokens * price[0] + usage.outputTokens * price[1]) / 1_000_000 : null;
}
