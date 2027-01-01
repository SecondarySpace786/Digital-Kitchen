import { offlineCaption } from "@/lib/marketing/offline";
import { GeminiError } from "./errors";
import type { GeminiGateway } from "./gateway";

export const SIMULATIONS = ["image_failure", "quota", "billing"] as const;
export type Simulation = (typeof SIMULATIONS)[number];

export const SAMPLE_ADS = ["/demo/ads/ember.svg", "/demo/ads/dusk.svg", "/demo/ads/cream.svg"];

const usage = { inputTokens: 0, outputTokens: 0 };
const line = (prompt: string, label: string) => prompt.match(new RegExp(`^${label}: (.+)$`, "m"))?.[1] ?? "";

/** Stands in for Gemini in demo workspaces: no network, no credits. */
export function createSimulatedGateway(failure: Simulation | null, pick = () => Math.floor(Math.random() * SAMPLE_ADS.length)): GeminiGateway {
  const failIfQuota = () => {
    if (failure === "quota") throw new GeminiError("QUOTA_EXCEEDED");
  };

  return {
    async generateText({ prompt, schema }) {
      failIfQuota();
      if (Object.hasOwn((schema?.properties ?? {}) as object, "topic")) return { text: JSON.stringify({ topic: "none" }), usage };
      const facts = {
        restaurantName: line(prompt, "Restaurant") || "Demo restaurant",
        productName: line(prompt, "Product") || "Demo dish",
        priceText: line(prompt, "Price"),
        description: line(prompt, "Description"),
        discountBadge: line(prompt, "Promo label"),
      };
      const language = /Roman Urdu: Urdu spoken/.test(prompt) ? "roman_urdu" : /only in Urdu/.test(prompt) ? "urdu" : "english";
      const pack = offlineCaption(facts, language);
      // A transform asks for one `text` field; captions ask for the whole pack.
      const single = Object.hasOwn((schema?.properties ?? {}) as object, "text");
      const sample = `[Sample] ${line(prompt, "Product")}: ${prompt.match(/^Text:\n(.+)$/m)?.[1].replace(/^\[Sample\][^:]*: /, "") ?? ""}`;
      const text = JSON.stringify(single ? { text: sample } : { ...pack, visualDirection: "Warm studio light on a dark stone table." });
      return { text, usage };
    },
    async streamText(_, onText) {
      failIfQuota();
      const text = "[Sample] In a live workspace with Gemini switched on, a short explanation of these figures appears here.";
      for (const piece of text.match(/.{1,24}(?:\s|$)/g) ?? [text]) onText(piece);
      return { text, usage };
    },
    async generateImage() {
      failIfQuota();
      if (failure === "billing") throw new GeminiError("BILLING_REQUIRED");
      if (failure === "image_failure") throw new GeminiError("TEMPORARILY_UNAVAILABLE");
      return { image: { data: "", mimeType: "image/svg+xml", url: SAMPLE_ADS[pick()] }, usage };
    },
    async getModel() {
      failIfQuota();
    },
    async listModels() {
      failIfQuota();
      return ["gemini-nano-banana-3", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"];
    },
  };
}
