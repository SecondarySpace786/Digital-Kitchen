import { z } from "zod";
import { asRecord } from "@/lib/cx/complaint-settings";
import type { CxLanguage } from "@/lib/cx/i18n";
import { REQUEST_KINDS, type RequestKind } from "@/lib/cx/service-requests";

const LANGUAGES = ["en", "roman", "ur"] as const satisfies readonly CxLanguage[];

export const cxSettingsSchema = z.object({
  guestOrderingEnabled: z.boolean(),
  groupOrderingEnabled: z.boolean(),
  /** OPEN: anyone at the table joins. APPROVAL: the organizer lets each person in. */
  groupJoinRule: z.enum(["OPEN", "APPROVAL"]),
  maxGroupParticipants: z.number().int().min(2).max(50),
  individualPaymentsEnabled: z.boolean(),
  sharedDishSplittingEnabled: z.boolean(),
  customSplitEnabled: z.boolean(),
  recommendationsEnabled: z.boolean(),
  favouritesEnabled: z.boolean(),
  reorderEnabled: z.boolean(),
  gamesEnabled: z.boolean(),
  feedbackEnabled: z.boolean(),
  complaintsEnabled: z.boolean(),
  waiterRequestsEnabled: z.boolean(),
  requestKinds: z.array(z.enum(REQUEST_KINDS as [RequestKind, ...RequestKind[]])).min(1),
  supportedLanguages: z.array(z.enum(LANGUAGES)).min(1).max(3),
  defaultLanguage: z.enum(LANGUAGES),
  welcomeMessage: z.string().trim().min(1).max(200),
  showPrepTime: z.boolean(),
  showIngredientsAndAllergens: z.boolean(),
  customerNotificationsEnabled: z.boolean(),
});

export type CustomerExperienceSettings = z.infer<typeof cxSettingsSchema>;

export const DEFAULT_CX_SETTINGS: CustomerExperienceSettings = {
  guestOrderingEnabled: true,
  groupOrderingEnabled: true,
  groupJoinRule: "OPEN",
  maxGroupParticipants: 12,
  individualPaymentsEnabled: true,
  sharedDishSplittingEnabled: true,
  customSplitEnabled: true,
  recommendationsEnabled: true,
  favouritesEnabled: true,
  reorderEnabled: true,
  gamesEnabled: true,
  feedbackEnabled: true,
  complaintsEnabled: true,
  waiterRequestsEnabled: true,
  requestKinds: REQUEST_KINDS,
  supportedLanguages: ["en", "roman", "ur"],
  defaultLanguage: "en",
  welcomeMessage: "Enjoy your dining experience.",
  showPrepTime: true,
  showIngredientsAndAllergens: true,
  customerNotificationsEnabled: true,
};

/** Keeps every valid saved value and falls back to the default for the rest. */
export function parseCxSettings(alertThresholds: unknown): CustomerExperienceSettings {
  const saved = asRecord(asRecord(alertThresholds).customerExperience);
  const valid = Object.entries(cxSettingsSchema.shape).flatMap(([key, schema]) => {
    const result = schema.safeParse(saved[key]);
    return result.success ? [[key, result.data]] : [];
  });
  const settings: CustomerExperienceSettings = { ...DEFAULT_CX_SETTINGS, ...Object.fromEntries(valid) };
  return settings.supportedLanguages.includes(settings.defaultLanguage)
    ? settings
    : { ...settings, defaultLanguage: settings.supportedLanguages[0] };
}
