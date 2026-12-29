import { z } from "zod";
import { captionPackSchema, type CaptionPack, type ImageMode, type Language, type ProductFacts } from "./studio";

const LANGUAGE_RULES: Record<Language, string> = {
  english: "Write in natural, punchy English.",
  urdu: "Write only in Urdu using the Urdu (Arabic) script, translating the product description too. Only the restaurant name, product name, price and hashtags may use Latin letters. " +
    "جواب صرف اردو رسم الخط میں لکھیں۔ رومن اردو یا انگریزی جملے ہرگز نہ لکھیں۔",
  roman_urdu: "Write only in Roman Urdu: Urdu spoken language spelled with English letters, as people in Pakistan text. Translate the product description too. No Urdu script, no plain English sentences.",
  english_urdu: "Write each field in English followed by the same message in Urdu script on a new line.",
  english_roman_urdu: "Mix English and Roman Urdu naturally, as Pakistani food pages do. No Urdu script.",
};

const factLines = (facts: ProductFacts) =>
  [
    `Restaurant: ${facts.restaurantName}`,
    `Product: ${facts.productName}`,
    facts.priceText && `Price: ${facts.priceText}`,
    facts.discountBadge && `Promo label: ${facts.discountBadge}`,
    facts.description && `Description: ${facts.description}`,
  ]
    .filter(Boolean)
    .join("\n");

const HONESTY =
  "Use only the facts above. Never invent or change prices, discounts, ingredients, sizes, offers, dates, phone numbers, addresses or links. " +
  "Do not write any phone number, address or link; the app adds them.";

type JsonSchema = { properties: Record<string, { description?: string; items?: { description?: string } }> };

/** The fast models follow a note on each field far better than a rule in the prompt. */
function noted(schema: z.ZodType, language: Language): Record<string, unknown> {
  const json = z.toJSONSchema(schema) as unknown as JsonSchema;
  if (language === "urdu") {
    for (const [key, property] of Object.entries(json.properties)) {
      if (key !== "hashtags" && key !== "visualDirection") {
        (property.items ?? property).description = "Urdu in Urdu script (اردو). Never Roman Urdu or English sentences.";
      }
    }
  }
  return json as unknown as Record<string, unknown>;
}

export const captionJsonSchema = (language: Language) => noted(captionPackSchema, language);
export const textSchema = z.object({ text: z.string() });
export const textJsonSchema = (language: Language) => noted(textSchema, language);

const ANGLES = [
  "hunger and craving",
  "sharing with family and friends",
  "treating yourself",
  "how easy it is to order",
  "freshness and aroma",
  "a satisfying meal break",
];

export function buildCaptionPrompt(
  facts: ProductFacts,
  language: Language,
  { avoid, pick = () => Math.floor(Math.random() * ANGLES.length) }: { avoid?: string; pick?: () => number } = {},
): string {
  return [
    "You write social media advertising copy for a restaurant.",
    factLines(facts),
    HONESTY,
    "Return: headline (max 6 words), description (1 sentence), instagram (max 60 words), facebook (max 80 words), " +
      "whatsapp (max 40 words), cta (max 4 words), hashtags (6, each starting with #), slogans (3), alternatives (3 other headlines).",
    "Use a few fitting emojis in instagram, facebook and whatsapp. No emojis in headline, description or cta.",
    `Creative angle for this version: ${ANGLES[pick()]}.`,
    avoid && `Write clearly different wording from this earlier version:\n${avoid}`,
    // Last, so that earlier wording in another language cannot override it.
    `Language for every field: ${LANGUAGE_RULES[language]}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const autoPostJsonSchema = (language: Language) =>
  noted(captionPackSchema.extend({ visualDirection: z.string() }), language);

export function buildAutoPostPrompt(facts: ProductFacts, language: Language, styleHint: string): string {
  return `${buildCaptionPrompt(facts, language)}\n\nHouse visual style: ${styleHint}\n\nAlso return visualDirection: one English paragraph describing the lighting, surface, background, props and camera angle for this product's advertising photo. No text, logos or prices in the scene, and no ingredient the facts do not mention.`;
}

export const TRANSFORMS = ["regenerate", "shorten", "expand", "rewrite", "translate"] as const;
export type Transform = (typeof TRANSFORMS)[number];

const TRANSFORM_RULES: Record<Transform, string> = {
  regenerate: "Write a fresh, clearly different version.",
  shorten: "Make it about half as long.",
  expand: "Make it about twice as long without adding any new claim.",
  rewrite: "Say the same thing in a different way.",
  translate: "Translate it, keeping names, numbers and hashtags unchanged.",
};

export const PARTS = ["headline", "description", "hashtags"] as const;
export type Part = (typeof PARTS)[number];

const PART_RULES: Record<Part, string> = {
  headline: "The text is a poster headline: at most 6 words, no emojis.",
  description: "The text is a poster subheadline: one sentence of at most 14 words, no emojis.",
  hashtags: "Return 6 hashtags, each starting with #, separated by spaces.",
};

export function buildTransformPrompt(text: string, action: Transform, facts: ProductFacts, language: Language, part?: Part): string {
  return [
    factLines(facts),
    `Text:\n${text || facts.productName}`,
    TRANSFORM_RULES[action],
    part && PART_RULES[part],
    LANGUAGE_RULES[language],
    HONESTY,
    "Return the new text in the text field, with nothing else.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const MODE_RULES: Record<ImageMode, string> = {
  background:
    "Create an empty advertising background for this product: surface, light and atmosphere only, with a clear space in the middle. Do not show the dish or any food on a plate.",
  preserve:
    "Keep the food in the attached photo exactly as it is: same items, toppings, portion, shape, colours and plate. Change only the surroundings, backdrop and lighting around it.",
  enhance:
    "Retouch the attached food photo: better lighting, sharpness, colour and depth. Do not add, remove or change any food, topping or portion.",
  advertise:
    "Create a professional restaurant advertisement photo with the product as the hero. When a photo is attached, the dish must clearly be the same dish.",
  edit: "Edit the attached advertisement image as instructed. Change nothing else.",
};

export function buildImagePrompt(input: {
  mode: ImageMode;
  facts: ProductFacts;
  styleHint: string;
  custom?: string;
  variation?: number;
}): string {
  const { mode, facts, styleHint, custom, variation = 0 } = input;
  return [
    MODE_RULES[mode],
    `Product: ${facts.productName}.${facts.description ? ` ${facts.description}` : ""}`,
    mode !== "edit" && `Art direction: ${styleHint}`,
    mode !== "edit" &&
      "Commercial food photography, cinematic lighting, shallow depth of field, product-focused composition. Keep calm space at the top and bottom for text added later.",
    custom && `Extra instructions: ${custom}`,
    variation > 0 && `Variation ${variation + 1}: use a noticeably different camera angle and arrangement.`,
    "Absolutely no text, letters, numbers, prices, logos, watermarks or QR codes in the image.",
  ]
    .filter(Boolean)
    .join("\n");
}

const digits = (value: string) =>
  value
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/(\d),(?=\d{3})/g, "$1")
    .match(/\d+(\.\d+)?/g) ?? [];

/** False when Urdu was asked for and the reply is not mostly Urdu script. Names may stay in Latin. */
export function inRequestedScript(text: string, language: Language): boolean {
  if (language !== "urdu") return true;
  const urdu = text.match(/[\u0600-\u06FF]/g)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  return urdu >= (urdu + latin) * 0.4;
}

/** Numbers in generated copy that the product facts do not contain, such as an invented price. */
export function findUnverifiedNumbers(copy: string | CaptionPack, facts: ProductFacts): string[] {
  const known = new Set(digits(factLines(facts)).map(Number));
  const text = typeof copy === "string" ? copy : Object.values(copy).flat().join("\n");
  return [...new Set(digits(text).filter((value) => !known.has(Number(value))))];
}
