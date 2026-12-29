import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyGeminiError, GeminiError } from "../lib/marketing/gemini/errors";
import { FAST_TEXT_MODEL, writeText } from "../lib/marketing/gemini/text";
import { isWorkspaceImage, loadReferenceImage } from "../lib/marketing/image-source";
import { createGeminiGateway, type GeminiGateway, type GenAiClient } from "../lib/marketing/gemini/gateway";
import { createSimulatedGateway } from "../lib/marketing/gemini/simulated";
import { checkLimits, type LimitState } from "../lib/marketing/limits";
import { offlineCaption, withContact } from "../lib/marketing/offline";
import { jpegToPdf } from "../lib/marketing/pdf";
import { estimateCost } from "../lib/marketing/pricing";
import { buildCaptionPrompt, buildImagePrompt, buildTransformPrompt, captionJsonSchema, findUnverifiedNumbers, inRequestedScript } from "../lib/marketing/prompts";
import { buildStatus, capabilityStatus, recordCheck } from "../lib/marketing/status";
import { aspectRatioFor, captionPackSchema, LANGUAGES } from "../lib/marketing/studio";

const facts = { restaurantName: "Big Slice", productName: "Big Pizza", priceText: "PKR 1,600", description: "", discountBadge: "SAVE 10%" };

/** Answers every model except those given an error. */
const textProvider = (failures: Record<string, Error>) =>
  ({
    generateText: async ({ model }: { model: string }) => {
      if (failures[model]) throw failures[model];
      return { text: "ok", usage: { inputTokens: 1, outputTokens: 1 } };
    },
  }) as unknown as GeminiGateway;

/** A stand-in SDK client that records what it was asked for. */
function fakeClient(reply: unknown) {
  const calls: Array<{ body: Record<string, unknown>; options: { maxRetries?: number } }> = [];
  const client = {
    interactions: {
      create: async (body: Record<string, unknown>, options: { maxRetries?: number }) => {
        calls.push({ body, options });
        if (reply instanceof Error) throw reply;
        return reply;
      },
    },
  } as unknown as GenAiClient;
  return { calls, client };
}

test("images go through interactions with the reference photo, ratio and no retry", async () => {
  const { calls, client } = fakeClient({
    steps: [{ type: "model_output", content: [{ type: "image", data: "QUJD", mime_type: "image/jpeg" }] }],
    usage: { total_input_tokens: 10, total_output_tokens: 1120 },
  });
  const result = await createGeminiGateway("", client).generateImage({
    model: "gemini-nano-banana-3", prompt: "an ad", aspectRatio: "9:16", reference: { data: "eHl6", mimeType: "image/png" },
  });
  assert.deepEqual(result.image, { data: "QUJD", mimeType: "image/jpeg" });
  assert.equal(result.usage.outputTokens, 1120);
  const [{ body, options }] = calls;
  assert.equal(body.model, "gemini-nano-banana-3");
  assert.deepEqual(body.response_format, { type: "image", mime_type: "image/jpeg", aspect_ratio: "9:16", image_size: "1K" });
  assert.deepEqual((body.input as Array<{ type: string }>).map((part) => part.type), ["image", "text"]);
  assert.equal(options.maxRetries, 0);
});

test("a reply without an image is an error, not an empty success", async () => {
  const { client } = fakeClient({ steps: [] });
  await assert.rejects(
    createGeminiGateway("", client).generateImage({ model: "m", prompt: "p", aspectRatio: "1:1" }),
    (error: GeminiError) => error.code === "EMPTY_RESPONSE",
  );
});

test("provider failures map to distinct states and never echo the key", () => {
  const cases: Array<[number, string, string]> = [
    [400, "API key not valid. Please pass a valid API key.", "INVALID_API_KEY"],
    [404, "models/gemini-nano-banana-3 is not found for API version v1beta, or is not supported for predict.", "MODEL_UNAVAILABLE"],
    [429, "You exceeded your current quota, please check your plan and billing details. limit: 0", "BILLING_REQUIRED"],
    [429, "You exceeded your current quota, please check your plan and billing details.", "QUOTA_EXCEEDED"],
    [429, "Too many requests", "RATE_LIMITED"],
    [503, "The model is overloaded", "TEMPORARILY_UNAVAILABLE"],
    [0, "fetch failed", "CONNECTION_FAILED"],
  ];
  for (const [status, message, code] of cases) {
    const error = Object.assign(new Error(`${message} key=SECRET`), { status });
    const classified = classifyGeminiError(error);
    assert.equal(classified.code, code, message);
    assert.ok(!classified.message.includes("SECRET"));
  }
});

test("the reason is read from the interactions error body", () => {
  const error = Object.assign(new Error('API error occurred: {"httpMeta":{}}'), {
    status: 400,
    body: '[{"error":{"message":"API key not valid.","details":[{"reason":"API_KEY_INVALID"}]}}]',
  });
  assert.equal(classifyGeminiError(error).code, "INVALID_API_KEY");
});

test("a key alone is only Configured; Connected needs a success on the current model", () => {
  assert.equal(capabilityStatus(false, "a").state, "Not Configured");
  assert.equal(capabilityStatus(true, "a").state, "Configured");
  const checks = recordCheck({}, "image", { ok: true, model: "a", at: "2026-01-01T00:00:00Z" });
  assert.equal(capabilityStatus(true, "a", checks.image).state, "Connected");
  assert.equal(capabilityStatus(true, "b", checks.image).state, "Configured");
  const failed = recordCheck(checks, "image", { ok: false, code: "BILLING_REQUIRED", model: "a", at: "2026-01-02T00:00:00Z" });
  const status = buildStatus({ apiKey: true, simulated: false, imagesEnabled: true, imageModel: "a", textModel: "t", checks: failed });
  assert.equal(status.image.state, "Billing Required");
  assert.equal(status.image.lastSuccessAt, "2026-01-01T00:00:00Z");
  assert.equal(status.billing, "required");
});

test("invented numbers in copy are reported; product numbers are not", () => {
  assert.deepEqual(findUnverifiedNumbers("Big Pizza only PKR 1600, save 10%!", facts), []);
  assert.deepEqual(findUnverifiedNumbers("Now 50% off, call 0300 1234567", facts), ["50", "0300", "1234567"]);
});

test("image prompts forbid drawn text and background mode asks for no dish", () => {
  for (const mode of ["background", "preserve", "advertise"] as const) {
    assert.match(buildImagePrompt({ mode, facts, styleHint: "dark" }), /no text/i);
  }
  assert.match(buildImagePrompt({ mode: "background", facts, styleHint: "dark" }), /Do not show the dish/);
});

test("offline copy exists in every language and keeps the real price", () => {
  for (const { id } of LANGUAGES) {
    const pack = captionPackSchema.parse(offlineCaption(facts, id));
    assert.match(pack.instagram, /PKR 1,600/);
  }
  assert.match(offlineCaption(facts, "urdu").instagram, /[\u0600-\u06FF]/);
  assert.doesNotMatch(offlineCaption(facts, "roman_urdu").instagram, /[\u0600-\u06FF]/);
  assert.match(withContact("Hello", { phone: "0300", orderUrl: "https://x.test" }), /0300[\s\S]*https:\/\/x\.test/);
});

test("app limits refuse work beyond the daily count and monthly spend", () => {
  const state: LimitState = {
    isImage: true, imagesToday: 0, captionsToday: 0, spentThisMonthUsd: 4.99, nextCostUsd: 0.0336,
    dailyImageLimit: 20, dailyTextLimit: 200, monthlySpendLimitUsd: 5,
  };
  assert.throws(() => checkLimits(state), /monthly spending/);
  assert.throws(() => checkLimits({ ...state, imagesToday: 20 }), /daily image/);
  assert.doesNotThrow(() => checkLimits({ ...state, spentThisMonthUsd: 0 }));
});

test("cost is estimated only for models with a known price", () => {
  const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, images: 0 };
  assert.equal(estimateCost("gemini-3.8-flash", usage, new Date("2026-12-31T00:00:00Z")), 4.5);
  assert.equal(estimateCost("gemini-3.8-flash", usage, new Date("2027-01-02T00:00:00Z")), 9);
  assert.equal(estimateCost("unknown", usage), null);
});

test("the simulated provider acts out each failure and leaves captions working", async () => {
  const request = { model: "m", prompt: "p", aspectRatio: "1:1" as const };
  await assert.rejects(createSimulatedGateway("billing").generateImage(request), /paid plan/);
  await assert.doesNotReject(createSimulatedGateway("billing").generateText({ model: "m", prompt: "Product: Tea" }));
  await assert.rejects(createSimulatedGateway("quota").generateText({ model: "m", prompt: "p" }), /quota/);
  const { image } = await createSimulatedGateway(null).generateImage(request);
  assert.match(image.url!, /^\/demo\/ads\//);
});

test("platform sizes map to supported aspect ratios", () => {
  assert.deepEqual(
    [[1080, 1080], [1080, 1920], [1200, 630], [1240, 1754]].map(([w, h]) => aspectRatioFor(w, h)),
    ["1:1", "9:16", "16:9", "3:4"],
  );
});

test("the PDF has a valid header, page and cross-reference offsets", () => {
  const pdf = Buffer.from(jpegToPdf(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 1080, 1080)).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.match(pdf, /\/MediaBox \[0 0 595 595\]/);
  const xref = Number(pdf.match(/startxref\n(\d+)/)![1]);
  assert.equal(pdf.slice(xref, xref + 4), "xref");
});

test("reference photos must be the product's own or this workspace's", async () => {
  const load = (url: string, trusted?: string) => loadReferenceImage(url, "rest1", trusted);
  assert.ok(isWorkspaceImage("/uploads/rest1/a.jpg", "rest1"));
  assert.ok(!isWorkspaceImage("/uploads/rest2/a.jpg", "rest1"));
  assert.ok(!isWorkspaceImage("/uploads/rest1/../rest2/a.jpg", "rest1"));
  await assert.rejects(load("https://example.com/a.jpg"), /cannot be used/);
  await assert.rejects(load("https://127.0.0.1/a.jpg", "https://127.0.0.1/a.jpg"), /cannot be used/);
  assert.equal((await load("data:image/png;base64,QUJD")).data, "QUJD");
});

test("a busy or slow text model falls back to the fast Gemini model", async () => {
  for (const code of ["TEMPORARILY_UNAVAILABLE", "RATE_LIMITED", "QUOTA_EXCEEDED"] as const) {
    const provider = textProvider({ "gemini-3.6-flash": new GeminiError(code) });
    const reply = await writeText(provider, "gemini-3.6-flash", { prompt: "p" });
    assert.equal(reply.model, FAST_TEXT_MODEL, code);
  }
});

test("when one fast model is busy too, the next one answers", async () => {
  const busy = new GeminiError("TEMPORARILY_UNAVAILABLE");
  const provider = textProvider({ "gemini-3.6-flash": busy, [FAST_TEXT_MODEL]: busy });
  const reply = await writeText(provider, "gemini-3.6-flash", { prompt: "p" });
  assert.equal(reply.model, "gemini-3.1-flash-lite");
});

test("a dropped connection moves on to another model", async () => {
  let calls = 0;
  const provider = {
    generateText: async () => {
      if (++calls === 1) throw new GeminiError("CONNECTION_FAILED");
      return { text: "ok", usage: { inputTokens: 1, outputTokens: 1 } };
    },
  } as unknown as GeminiGateway;
  await writeText(provider, FAST_TEXT_MODEL, { prompt: "p" });
  assert.equal(calls, 2);
});

test("a configuration error is reported, not hidden behind the fallback", async () => {
  const provider = textProvider({ "gemini-3.6-flash": new GeminiError("INVALID_API_KEY") });
  await assert.rejects(writeText(provider, "gemini-3.6-flash", { prompt: "p" }), /rejected/);
});

test("a timeout reads as a busy service, not a network failure", () => {
  const timeout = Object.assign(new Error("Request timed out: TimeoutError: The operation was aborted due to timeout"), { name: "APIConnectionTimeoutError" });
  assert.equal(classifyGeminiError(timeout).code, "TEMPORARILY_UNAVAILABLE");
});

test("status names the model that actually wrote the copy", () => {
  const checks = recordCheck({}, "text", { ok: true, model: "slow", usedModel: "fast", at: "2026-01-01T00:00:00Z" });
  assert.equal(capabilityStatus(true, "slow", checks.text).usedModel, "fast");
});

test("each caption prompt takes a new angle and avoids the previous wording", () => {
  const first = buildCaptionPrompt(facts, "english", { pick: () => 0 });
  const second = buildCaptionPrompt(facts, "english", { pick: () => 1, avoid: "Old headline" });
  assert.notEqual(first, second);
  assert.match(second, /Old headline/);
});

test("a single part gets its own length rule", () => {
  assert.match(buildTransformPrompt("", "regenerate", facts, "english", "hashtags"), /6 hashtags/);
  assert.match(buildTransformPrompt("x", "regenerate", facts, "english", "headline"), /6 words/);
});

test("the chosen language is stated after the earlier wording, which may be in another one", () => {
  const prompt = buildCaptionPrompt(facts, "urdu", { avoid: "Bhook lagi hai?" });
  assert.ok(prompt.indexOf("Write only in Urdu") > prompt.indexOf("Bhook lagi hai?"));
});

test("Urdu requests note the script on every field and refuse a Roman reply", () => {
  assert.match(JSON.stringify(captionJsonSchema("urdu")), /Urdu script/);
  assert.doesNotMatch(JSON.stringify(captionJsonSchema("english")), /Urdu script/);
  assert.ok(inRequestedScript("Digital Restaurant کا Big Pizza ابھی آرڈر کریں اور مزے لیں", "urdu"));
  assert.ok(!inRequestedScript("Big Pizza abhi order karein", "urdu"));
  assert.ok(inRequestedScript("Big Pizza abhi order karein", "roman_urdu"));
});
