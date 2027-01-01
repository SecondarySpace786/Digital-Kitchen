import { z } from "zod";

export const ANSWER_LANGUAGES = ["auto", "en", "ur", "roman"] as const;
export const RETENTION_DAYS = [0, 7, 30, 90, 365] as const;

/** Everything a restaurant can choose about its assistant. Missing values take the safe default. */
export const aiSettingsSchema = z.object({
  language: z.enum(ANSWER_LANGUAGES).catch("auto"),
  voice: z.boolean().catch(true),
  briefings: z.boolean().catch(true),
  actions: z.boolean().catch(true),
  /** Lets Gemini work out questions the built-in rules do not understand. Only the masked question is sent. */
  geminiHelp: z.boolean().catch(true),
  /** Lets Gemini explain an answer. This sends the totals of that answer, never names or contact details. */
  shareTotals: z.boolean().catch(false),
  dailyGemini: z.number().int().min(0).max(1000).catch(100),
  /** How long conversations are kept. 0 keeps none. */
  retentionDays: z.union(RETENTION_DAYS.map((d) => z.literal(d))).catch(90),
});
export type AiSettingsData = z.infer<typeof aiSettingsSchema>;
export const readAiSettings = (stored: unknown): AiSettingsData => aiSettingsSchema.parse(stored && typeof stored === "object" ? stored : {});
