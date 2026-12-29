/** Types and schemas shared by the Marketing Studio server and browser. */
import { z } from "zod";

export const LANGUAGES = [
  { id: "english", label: "English" },
  { id: "urdu", label: "Urdu (اردو)" },
  { id: "roman_urdu", label: "Roman Urdu" },
  { id: "english_urdu", label: "English + Urdu" },
  { id: "english_roman_urdu", label: "English + Roman Urdu" },
] as const;
export const languageSchema = z.enum(LANGUAGES.map((l) => l.id) as [string, ...string[]]);
export type Language = (typeof LANGUAGES)[number]["id"];

export const IMAGE_MODES = [
  { id: "background", label: "Generate Background Only", hint: "AI paints an empty scene; your real photo is placed on top, untouched.", needsPhoto: false },
  { id: "preserve", label: "Preserve Original Dish", hint: "AI is told to keep the dish as it is and change only the surroundings.", needsPhoto: true },
  { id: "enhance", label: "Enhance Original Dish", hint: "Better light, focus and colour for your photo.", needsPhoto: true },
  { id: "advertise", label: "Generate AI Advertisement", hint: "A new advertising shot of this dish.", needsPhoto: false },
  { id: "edit", label: "Edit Existing Advertisement", hint: "Change the current AI image with your instructions.", needsPhoto: true },
] as const;
export type ImageMode = (typeof IMAGE_MODES)[number]["id"];
export const imageModeSchema = z.enum(IMAGE_MODES.map((m) => m.id) as [ImageMode, ...ImageMode[]]);

export const ASPECT_RATIOS = ["1:1", "9:16", "16:9", "3:4"] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

export const aspectRatioFor = (width: number, height: number): AspectRatio =>
  ASPECT_RATIOS.map((ratio) => {
    const [w, h] = ratio.split(":").map(Number);
    return { ratio, gap: Math.abs(Math.log(width / height) - Math.log(w / h)) };
  }).sort((a, b) => a.gap - b.gap)[0].ratio;

export const captionPackSchema = z.object({
  headline: z.string(),
  description: z.string(),
  instagram: z.string(),
  facebook: z.string(),
  whatsapp: z.string(),
  cta: z.string(),
  hashtags: z.array(z.string()),
  slogans: z.array(z.string()),
  alternatives: z.array(z.string()),
});
export type CaptionPack = z.infer<typeof captionPackSchema>;

export const factsSchema = z.object({
  restaurantName: z.string().min(1).max(120),
  productName: z.string().min(1).max(120),
  priceText: z.string().max(40).default(""),
  description: z.string().max(600).default(""),
  discountBadge: z.string().max(40).default(""),
});
export type ProductFacts = z.infer<typeof factsSchema>;

export const designSchema = z.object({
  source: z.string().max(80).default(""),
  productName: z.string().max(120),
  productImage: z.string().max(600).nullable(),
  priceText: z.string().max(40),
  discountBadge: z.string().max(40),
  headline: z.string().max(120),
  subheadline: z.string().max(300),
  cta: z.string().max(60),
  styleId: z.string().max(40),
  platformId: z.string().max(40),
  language: languageSchema,
  imageMode: imageModeSchema,
  customPrompt: z.string().max(600),
  showLogo: z.boolean(),
  showPrice: z.boolean(),
  showQr: z.boolean(),
  showContact: z.boolean(),
  showPhoto: z.boolean(),
  phone: z.string().max(60),
  address: z.string().max(200),
  orderUrl: z.string().max(300),
  caption: captionPackSchema.nullable(),
  captionSource: z.enum(["gemini", "offline", "simulated", "manual"]),
  captionModel: z.string().max(80).nullable(),
  imageModel: z.string().max(80).nullable(),
  imageHistory: z.array(z.object({ url: z.string().max(600), model: z.string().max(80), createdAt: z.string() })).max(30),
});
export type DesignData = z.infer<typeof designSchema>;

export const GEMINI_STATES = [
  "Connected",
  "Configured",
  "Not Configured",
  "Connection Failed",
  "Invalid API Key",
  "Model Unavailable",
  "Billing Required",
  "Quota Exceeded",
  "Rate Limited",
  "Temporarily Unavailable",
] as const;
export type GeminiState = (typeof GEMINI_STATES)[number];

export interface CapabilityStatus {
  state: GeminiState;
  model: string;
  usedModel?: string;
  checkedAt: string | null;
  lastSuccessAt: string | null;
}

export interface MarketingStatus {
  simulated: boolean;
  apiKeyConfigured: boolean;
  imagesEnabled: boolean;
  connection: CapabilityStatus;
  image: CapabilityStatus;
  text: CapabilityStatus;
  billing: "verified" | "required" | "unverified";
}

export interface StudioImage {
  imageUrl: string;
  model: string;
  simulated: boolean;
  estimatedCostUsd: number | null;
  warning?: string;
}

export interface StudioCaption {
  pack: CaptionPack;
  model: string;
  simulated: boolean;
  /** Numbers in the copy that are not in the product facts. */
  unverified: string[];
}
