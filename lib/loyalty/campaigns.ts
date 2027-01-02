import { z } from "zod";
import { CHANNELS } from "./program";
import { segmentRulesSchema } from "./segments";

export const CONSENT_CHANNELS = {
  EMAIL: "Promotional email",
  WHATSAPP: "Promotional WhatsApp",
  IN_APP: "Offers in this app",
  BIRTHDAY: "Birthday offers",
  RECOMMENDATIONS: "Personal recommendations",
  REWARDS: "Reward updates",
} as const;
export type ConsentChannel = keyof typeof CONSENT_CHANNELS;

export const MESSAGE_CHANNELS = { EMAIL: "Email", WHATSAPP: "WhatsApp", IN_APP: "In-app" } as const;
export type MessageChannel = keyof typeof MESSAGE_CHANNELS;

/** The permissions a message needs: the way it is sent, and what it is about. */
export function permissionsFor(channel: string, purpose: string): ConsentChannel[] {
  const topic = purpose === "BIRTHDAY" ? (["BIRTHDAY"] as const) : purpose === "REWARDS" ? (["REWARDS"] as const) : [];
  return [channel as MessageChannel, ...topic];
}

export const CAMPAIGN_STATUSES = {
  DRAFT: "Draft",
  PENDING_APPROVAL: "Pending approval",
  SCHEDULED: "Scheduled",
  PROCESSING: "Processing",
  PAUSED: "Paused",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  FAILED: "Failed",
} as const;
export type CampaignStatus = keyof typeof CAMPAIGN_STATUSES;

const MOVES: Record<string, { from: CampaignStatus[]; to: CampaignStatus }> = {
  submit: { from: ["DRAFT"], to: "PENDING_APPROVAL" },
  approve: { from: ["PENDING_APPROVAL"], to: "SCHEDULED" },
  reject: { from: ["PENDING_APPROVAL"], to: "DRAFT" },
  pause: { from: ["SCHEDULED", "PROCESSING"], to: "PAUSED" },
  resume: { from: ["PAUSED"], to: "SCHEDULED" },
  cancel: { from: ["DRAFT", "PENDING_APPROVAL", "SCHEDULED", "PROCESSING", "PAUSED", "FAILED"], to: "CANCELLED" },
  retry: { from: ["FAILED"], to: "SCHEDULED" },
};
export type CampaignMove = "submit" | "approve" | "reject" | "pause" | "resume" | "cancel" | "retry";
export const campaignMove = (move: CampaignMove) => MOVES[move];
export const movesFor = (status: string) => (Object.keys(MOVES) as CampaignMove[]).filter((m) => (MOVES[m].from as string[]).includes(status));
/** Until the first message goes out. Editing always asks for approval again. */
export const EDITABLE: CampaignStatus[] = ["DRAFT", "PENDING_APPROVAL", "SCHEDULED", "PAUSED"];

export const CAMPAIGN_TYPES = {
  PROMOTION: "Promotion", WIN_BACK: "Win customers back", NEW_DISH: "New dish", EVENT: "Event", LOYALTY: "Loyalty", ANNOUNCEMENT: "Announcement",
} as const;

const text = (max: number) => z.string().trim().max(max);
const id = z.string().min(1).max(64);

export const audienceSchema = z.object({
  mode: z.enum(["ALL", "SEGMENT", "LEVELS", "SELECTED"]).default("ALL"),
  segmentId: id.nullish(),
  rules: segmentRulesSchema.nullish(),
  levelIds: z.array(id).max(20).default([]),
  customerIds: z.array(id).max(2000).default([]),
}).refine((a) => a.mode !== "SEGMENT" || a.segmentId || a.rules, "Choose a segment.")
  .refine((a) => a.mode !== "LEVELS" || a.levelIds.length, "Choose at least one membership level.")
  .refine((a) => a.mode !== "SELECTED" || a.customerIds.length, "Choose at least one customer.");
export type Audience = z.infer<typeof audienceSchema>;

export const isWebLink = (value: string) => /^https?:\/\/[^\s]+$/i.test(value) || /^\/(?!\/)[^\s]*$/.test(value);

export const contentSchema = z.object({
  subject: text(150).min(1, "Write a subject."),
  body: text(3000).min(1, "Write the message."),
  ctaLabel: text(40).default(""),
  ctaUrl: text(500).default("").refine((v) => !v || isWebLink(v), "Enter a link that starts with https://"),
  /** Name and language of a template approved in WhatsApp Manager. */
  whatsappTemplate: text(100).default(""),
  whatsappLanguage: text(12).default("en"),
});
export type CampaignContent = z.infer<typeof contentSchema>;

export const campaignSchema = z.object({
  name: text(100).min(2, "Name the campaign."),
  type: z.enum(Object.keys(CAMPAIGN_TYPES) as [keyof typeof CAMPAIGN_TYPES, ...(keyof typeof CAMPAIGN_TYPES)[]]).default("PROMOTION"),
  description: text(500).default(""),
  objective: text(200).default(""),
  audience: audienceSchema,
  channels: z.array(z.enum(Object.keys(MESSAGE_CHANNELS) as [MessageChannel, ...MessageChannel[]])).min(1, "Choose how to send it."),
  content: contentSchema,
  offerId: id.nullish(),
  designId: id.nullish(),
  /** "2026-01-31T19:00" on the restaurant's clock. Empty sends as soon as it is approved. */
  scheduledFor: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a date and time."), z.literal("")]).default(""),
  repeat: z.enum(["WEEKLY", "MONTHLY"]).nullish(),
});
export type CampaignInput = z.infer<typeof campaignSchema>;

export const PLACEHOLDERS = ["name", "restaurant", "points", "level", "coupon", "reward", "expiry", "address", "phone", "city", "link", "menu"] as const;

/** Unknown placeholders become empty, so a customer never reads {{something}}. */
export const personalize = (source: string, values: Partial<Record<(typeof PLACEHOLDERS)[number], string>>) =>
  source.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => (values as Record<string, string | undefined>)[key] ?? "").replace(/[ \t]{2,}/g, " ").replace(/ ([,.!?])/g, "$1");

export const TRIGGERS = {
  JOINED: { label: "Joins the loyalty program", value: null },
  FIRST_ORDER: { label: "Completes a first order", value: null },
  ORDER_COMPLETED: { label: "Completes an order", value: null },
  SPEND_REACHED: { label: "Total spending reaches", value: "amount" },
  LEVEL_UP: { label: "Reaches a higher membership level", value: null },
  BIRTHDAY: { label: "Birthday is coming up in", value: "days" },
  ANNIVERSARY: { label: "Anniversary is coming up in", value: "days" },
  POINTS_EXPIRING: { label: "Points are about to expire", value: null },
  INACTIVE: { label: "Has not ordered for", value: "days" },
  STAMPS_COMPLETED: { label: "Completes a stamp card", value: null },
  REFERRAL: { label: "A friend they invited orders", value: null },
} as const;
export type Trigger = keyof typeof TRIGGERS;

export const conditionsSchema = z.object({
  levelIds: z.array(id).max(20).default([]),
  segmentId: id.nullish(),
  minSpend: z.number().min(0).max(100_000_000).nullish(),
  /** The order must be exactly this one, such as the fifth. */
  orderCount: z.number().int().min(1).max(100_000).nullish(),
  /** With EVERY, repeat at each multiple of orderCount. */
  languages: z.array(z.enum(["en", "roman", "ur"])).default([]),
  channels: z.array(z.enum(CHANNELS)).default([]),
  consent: z.enum(["EMAIL", "WHATSAPP", "IN_APP"]).nullish(),
  /** At least this many days since this rule last did something for the customer. */
  everyDays: z.number().int().min(1).max(3650).nullish(),
});
export type Conditions = z.infer<typeof conditionsSchema>;

const message = { subject: text(150).min(1), body: text(3000).min(1), ctaLabel: text(40).default(""), ctaUrl: contentSchema.shape.ctaUrl };
export const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("AWARD_POINTS"), points: z.number().int().min(1).max(100_000) }),
  z.object({ type: z.literal("ISSUE_COUPON"), offerId: id }),
  z.object({ type: z.literal("UNLOCK_REWARD"), rewardId: id }),
  z.object({ type: z.literal("EMAIL"), ...message }),
  z.object({ type: z.literal("WHATSAPP"), ...message, whatsappTemplate: contentSchema.shape.whatsappTemplate, whatsappLanguage: contentSchema.shape.whatsappLanguage }),
  z.object({ type: z.literal("IN_APP"), ...message }),
  z.object({ type: z.literal("NOTIFY_STAFF"), note: text(300).min(1) }),
]);
export type AutomationAction = z.infer<typeof actionSchema>;

export const ACTIONS: Record<AutomationAction["type"], string> = {
  AWARD_POINTS: "Award points", ISSUE_COUPON: "Issue a coupon", UNLOCK_REWARD: "Unlock a reward",
  EMAIL: "Queue an email", WHATSAPP: "Queue a WhatsApp message", IN_APP: "Show an in-app message", NOTIFY_STAFF: "Notify management",
};

export const automationSchema = z.object({
  name: text(100).min(2, "Name the automation."),
  trigger: z.enum(Object.keys(TRIGGERS) as [Trigger, ...Trigger[]]),
  value: z.number().int().min(0).max(100_000_000).nullish(),
  conditions: conditionsSchema,
  actions: z.array(actionSchema).min(1, "Choose what should happen.").max(5),
  repeat: z.enum(["ONCE", "EVERY"]).default("ONCE"),
  isActive: z.boolean().default(false),
}).refine((a) => !TRIGGERS[a.trigger].value || (a.value ?? 0) > 0 || a.trigger === "BIRTHDAY" || a.trigger === "ANNIVERSARY", { message: "Enter the number this trigger needs.", path: ["value"] });
export type AutomationInput = z.infer<typeof automationSchema>;

export interface EventFacts {
  /** Finished orders, counting the one that caused the event. */
  orders: number;
  spend: number;
  levelId: string | null;
  language: string | null;
  channel: string | null;
  consents: string[];
  inSegment: boolean;
  /** Days since this rule last ran for the customer. */
  daysSinceRun: number | null;
}

/** Why a rule does not apply to an event. Null means it does. */
export function unmetCondition(rule: { conditions: Conditions; repeat: string }, facts: EventFacts): string | null {
  const c = rule.conditions;
  if (rule.repeat === "ONCE" && facts.daysSinceRun !== null) return "Already done for this customer";
  if (c.orderCount) {
    const hit = rule.repeat === "EVERY" ? facts.orders > 0 && facts.orders % c.orderCount === 0 : facts.orders === c.orderCount;
    if (!hit) return `Order ${facts.orders}, not ${c.orderCount}`;
  }
  if (c.levelIds.length && !c.levelIds.includes(facts.levelId ?? "")) return "Different membership level";
  if (c.segmentId && !facts.inSegment) return "Not in the segment";
  if (c.minSpend && facts.spend < c.minSpend) return "Has not spent enough";
  if (c.languages.length && !(c.languages as string[]).includes(facts.language ?? "en")) return "Different language";
  if (c.channels.length && !(c.channels as string[]).includes(facts.channel ?? "")) return "Different kind of order";
  if (c.consent && !facts.consents.includes(c.consent)) return "No permission for messages";
  if (c.everyDays && facts.daysSinceRun !== null && facts.daysSinceRun < c.everyDays) return "Done too recently";
  return null;
}

/** The next time a repeating campaign goes out. A month without that day uses its last one. */
export function nextRun(from: { year: number; month: number; day: number; hour: number; minute: number }, repeat: string, times = 1): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  let date: Date;
  if (repeat === "WEEKLY") date = new Date(Date.UTC(from.year, from.month - 1, from.day + 7 * times));
  else {
    const last = new Date(Date.UTC(from.year, from.month - 1 + times + 1, 0)).getUTCDate();
    date = new Date(Date.UTC(from.year, from.month - 1 + times, Math.min(from.day, last)));
  }
  return `${date.toISOString().slice(0, 10)}T${pad(from.hour)}:${pad(from.minute)}`;
}
