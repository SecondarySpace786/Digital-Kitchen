import { z } from "zod";

/** Branch settings head office may share. Each names the columns of the restaurant record it stands for. */
export const SHARED_SETTINGS = {
  tax: { label: "Tax", fields: ["taxRate", "taxLabel"], note: "Rate and name of the tax on every bill" },
  service: { label: "Service charge", fields: ["serviceChargeRate"], note: "Added to dine-in bills" },
  receipts: { label: "Receipts", fields: ["receiptFooterNote", "showWifiOnBill"], note: "Footer text and Wi-Fi on the bill" },
  payments: { label: "Payment methods", fields: ["acceptedPaymentMethods"], note: "What guests may pay with. Bank accounts stay with the branch" },
  hours: { label: "Opening hours", fields: ["openingTime", "closingTime", "openingDays"], note: "Daily hours and working days" },
  bookings: { label: "Bookings", fields: ["reservationSlotMinutes", "onlineBookingEnabled", "waitlistEnabled", "maxBookingPartySize"], note: "Online booking rules" },
  guests: { label: "Guest features", fields: ["aiAssistantEnabled", "aiMenuEnabled", "publicReviewsEnabled", "reviewsPerPage"], note: "Smart menu and public reviews" },
  alerts: { label: "Staff alerts", fields: ["alertNewOrder", "alertWaiterCall", "alertNewBooking", "soundAlertsEnabled"], note: "Sounds and pop-ups" },
} as const;

export type SharedSetting = keyof typeof SHARED_SETTINGS;
export const SHARED_SETTING_KEYS = Object.keys(SHARED_SETTINGS) as SharedSetting[];

/**
 * FREE: every branch decides. SHARED: branches follow head office until they change it. LOCKED: only head office changes it.
 */
export type SettingMode = "FREE" | "SHARED" | "LOCKED";

const settingsSchema = z.object({
  modes: z.partialRecord(z.enum(SHARED_SETTING_KEYS as [SharedSetting, ...SharedSetting[]]), z.enum(["FREE", "SHARED", "LOCKED"])).catch({}).default({}),
  values: z.record(z.string(), z.unknown()).catch({}).default({}),
  loyalty: z.object({
    scope: z.enum(["BRANCH", "ORGANIZATION", "SELECTED"]).catch("BRANCH").default("BRANCH"),
    branchIds: z.array(z.string()).catch([]).default([]),
  }).catch({ scope: "BRANCH", branchIds: [] }).default({ scope: "BRANCH", branchIds: [] }),
  customers: z.object({
    /** Customers are joined across branches only after the owner switches it on. */
    shared: z.boolean().catch(false).default(false),
    complaintAlerts: z.boolean().catch(true).default(true),
    complaintDays: z.number().int().min(1).max(365).catch(90).default(90),
  }).catch({ shared: false, complaintAlerts: true, complaintDays: 90 }).default({ shared: false, complaintAlerts: true, complaintDays: 90 }),
  health: z.object({
    quietMinutes: z.number().int().min(5).max(1440).catch(30).default(30),
    waitingOperations: z.number().int().min(1).max(1000).catch(20).default(20),
    alerts: z.boolean().catch(true).default(true),
  }).catch({ quietMinutes: 30, waitingOperations: 20, alerts: true }).default({ quietMinutes: 30, waitingOperations: 20, alerts: true }),
  transfers: z.object({
    /** Someone other than the person who asked has to approve. */
    separateApproval: z.boolean().catch(false).default(false),
  }).catch({ separateApproval: false }).default({ separateApproval: false }),
  /** How a branch is suggested to customers. Zero waiting orders means no limit. */
  routing: z.object({
    by: z.enum(["TIME", "DISTANCE", "FEE"]).catch("TIME").default("TIME"),
    maxWaiting: z.number().int().min(0).max(1000).catch(0).default(0),
  }).catch({ by: "TIME", maxWaiting: 0 }).default({ by: "TIME", maxWaiting: 0 }),
  publicPage: z.boolean().catch(true).default(true),
});

export type OrganizationSettings = z.infer<typeof settingsSchema>;
export const parseOrganizationSettings = (value: unknown): OrganizationSettings => settingsSchema.parse(value && typeof value === "object" ? value : {});

const branchSettingsSchema = z.object({ own: z.array(z.string()).catch([]).default([]) });
/** Shared settings a branch replaced with its own. */
export const ownSettingsOf = (value: unknown) => branchSettingsSchema.parse(value && typeof value === "object" ? value : {}).own as SharedSetting[];

export type SettingState = "FREE" | "INHERITED" | "OVERRIDDEN" | "LOCKED";
export function stateOf(setting: SharedSetting, organization: OrganizationSettings, own: SharedSetting[]): SettingState {
  const mode = organization.modes[setting] ?? "FREE";
  if (mode === "FREE") return "FREE";
  if (mode === "LOCKED") return "LOCKED";
  return own.includes(setting) ? "OVERRIDDEN" : "INHERITED";
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null) || (a !== null && b !== null && a !== "" && b !== "" && Number(a) === Number(b) && !Number.isNaN(Number(a)) && typeof a !== "boolean" && !Array.isArray(a));

/** Which shared settings an edit of the restaurant record would change. */
export function touchedSettings(before: Record<string, unknown>, change: Record<string, unknown>): SharedSetting[] {
  return SHARED_SETTING_KEYS.filter((key) =>
    SHARED_SETTINGS[key].fields.some((field) => change[field] !== undefined && !same(before[field], change[field])));
}
