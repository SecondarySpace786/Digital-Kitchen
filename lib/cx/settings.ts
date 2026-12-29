import type { CxLanguage } from "@/lib/cx/i18n";

export type ComplaintStatus =
  | "SUBMITTED"
  | "ACKNOWLEDGED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED";

export const COMPLAINT_STATUSES: ComplaintStatus[] = [
  "SUBMITTED",
  "ACKNOWLEDGED",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
];

export const COMPLAINT_CATEGORIES = [
  "Food Quality",
  "Service Speed",
  "Staff Behaviour",
  "Cleanliness",
  "Order Accuracy",
  "Billing & Payment",
  "Allergy / Dietary",
  "Other",
] as const;

export interface CustomerExperienceSettings {
  guestOrderingEnabled: boolean;
  groupOrderingEnabled: boolean;
  maxGroupParticipants: number;
  individualPaymentsEnabled: boolean;
  sharedDishSplittingEnabled: boolean;
  customSplitEnabled: boolean;
  recommendationsEnabled: boolean;
  favouritesEnabled: boolean;
  reorderEnabled: boolean;
  gamesEnabled: boolean;
  feedbackEnabled: boolean;
  complaintsEnabled: boolean;
  waiterRequestsEnabled: boolean;
  supportedLanguages: CxLanguage[];
  defaultLanguage: CxLanguage;
  welcomeMessage: string;
  showPrepTime: boolean;
  showIngredientsAndAllergens: boolean;
  customerNotificationsEnabled: boolean;
}

export const DEFAULT_CX_SETTINGS: CustomerExperienceSettings = {
  guestOrderingEnabled: true,
  groupOrderingEnabled: true,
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
  supportedLanguages: ["en", "roman", "ur"],
  defaultLanguage: "en",
  welcomeMessage: "Enjoy your dining experience.",
  showPrepTime: true,
  showIngredientsAndAllergens: true,
  customerNotificationsEnabled: true,
};

export function parseCxSettings(alertThresholds: unknown): CustomerExperienceSettings {
  const root =
    alertThresholds && typeof alertThresholds === "object" && !Array.isArray(alertThresholds)
      ? (alertThresholds as Record<string, unknown>)
      : {};
  const raw =
    root.customerExperience &&
    typeof root.customerExperience === "object" &&
    !Array.isArray(root.customerExperience)
      ? (root.customerExperience as Partial<CustomerExperienceSettings>)
      : {};

  const supported = Array.isArray(raw.supportedLanguages)
    ? raw.supportedLanguages.filter((l): l is CxLanguage => l === "en" || l === "ur" || l === "roman")
    : DEFAULT_CX_SETTINGS.supportedLanguages;

  const defaultLang: CxLanguage =
    raw.defaultLanguage === "en" || raw.defaultLanguage === "ur" || raw.defaultLanguage === "roman"
      ? raw.defaultLanguage
      : DEFAULT_CX_SETTINGS.defaultLanguage;

  return {
    ...DEFAULT_CX_SETTINGS,
    ...raw,
    supportedLanguages: supported.length > 0 ? supported : ["en"],
    defaultLanguage: defaultLang,
    maxGroupParticipants: Math.min(
      50,
      Math.max(2, Number(raw.maxGroupParticipants ?? DEFAULT_CX_SETTINGS.maxGroupParticipants) || 12)
    ),
    welcomeMessage:
      typeof raw.welcomeMessage === "string" && raw.welcomeMessage.trim()
        ? raw.welcomeMessage.trim().slice(0, 200)
        : DEFAULT_CX_SETTINGS.welcomeMessage,
  };
}
