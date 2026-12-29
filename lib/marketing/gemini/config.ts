import "server-only";
import { FAST_TEXT_MODEL } from "./text";

export const DEFAULT_IMAGE_MODEL = "gemini-nano-banana-3";
export const DEFAULT_TEXT_MODEL = FAST_TEXT_MODEL;

export function getGeminiConfig() {
  return {
    apiKey: process.env.GEMINI_API_KEY?.trim() || "",
    imageModel: process.env.GEMINI_IMAGE_MODEL?.trim() || DEFAULT_IMAGE_MODEL,
    textModel: process.env.GEMINI_TEXT_MODEL?.trim() || DEFAULT_TEXT_MODEL,
    // Image generation is billed, so it stays off unless asked for.
    imagesEnabled: process.env.GEMINI_IMAGE_GENERATION?.trim() === "enabled",
  };
}
