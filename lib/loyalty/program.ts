import { z } from "zod";

export const CHANNELS = ["DINE_IN", "TAKEAWAY", "DELIVERY"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABELS: Record<Channel, string> = { DINE_IN: "Dine-in", TAKEAWAY: "Takeaway", DELIVERY: "Delivery" };

const whole = (max: number) => z.number().int().min(0).max(max);
const money = z.number().min(0).max(10_000_000);
const optionalLimit = z.number().int().min(1).max(10_000_000).nullable();
const ids = z.array(z.string().min(1).max(64)).max(500);
const channels = z.array(z.enum(CHANNELS));

const earnSchema = z.object({
  mode: z.enum(["FLAT", "SPEND"]).default("FLAT"),
  /** FLAT: points for each finished order. */
  flatPoints: whole(100_000).default(10),
  /** SPEND: every `spendPer` of eligible spending earns `pointsPer`. */
  spendPer: z.number().positive().max(10_000_000).default(100),
  pointsPer: whole(100_000).default(1),
  minOrder: money.default(0),
  maxPerOrder: optionalLimit.default(null),
  maxPerDay: optionalLimit.default(null),
  maxBalance: optionalLimit.default(null),
  channels: channels.min(1, "Choose at least one kind of order.").default([...CHANNELS]),
  includeProducts: ids.default([]),
  excludeProducts: ids.default([]),
  excludeCategories: ids.default([]),
  onTax: z.boolean().default(false),
  onService: z.boolean().default(false),
  onDelivery: z.boolean().default(false),
  onDiscounted: z.boolean().default(true),
  expiryDays: z.number().int().min(1).max(3650).nullable().default(null),
  reviewPoints: whole(10_000).default(5),
});

const redeemSchema = z.object({
  /** Money one point is worth at checkout. Zero means points are only spent in the Reward Store. */
  pointValue: money.default(0),
  minPoints: whole(1_000_000).default(0),
  maxPoints: optionalLimit.default(null),
  maxPercent: z.number().min(1).max(100).default(50),
});

const levelSchema = z.object({
  /** Days of history that count. Null counts everything. */
  periodDays: z.number().int().min(1).max(3650).nullable().default(365),
  validDays: z.number().int().min(1).max(3650).default(365),
  graceDays: whole(365).default(30),
  downgrade: z.boolean().default(true),
  match: z.enum(["ANY", "ALL"]).default("ALL"),
});

const stackingSchema = z.object({
  couponWithHappyHour: z.boolean().default(false),
  couponWithLevel: z.boolean().default(true),
  couponWithVoucher: z.boolean().default(false),
  couponWithPoints: z.boolean().default(true),
  maxPercent: z.number().min(1).max(100).default(100),
});

const occasionSchema = z.object({
  enabled: z.boolean().default(false),
  points: whole(100_000).default(0),
  rewardId: z.string().max(64).nullable().default(null),
  daysBefore: whole(60).default(0),
  validDays: z.number().int().min(1).max(365).default(14),
});

const referralSchema = z.object({
  enabled: z.boolean().default(false),
  referrerPoints: whole(100_000).default(100),
  refereePercent: z.number().min(0).max(100).default(10),
  refereeMaxDiscount: money.default(500),
  minOrder: money.default(0),
  maxPerReferrer: optionalLimit.default(null),
  validDays: z.number().int().min(1).max(365).default(30),
});

export const programSchema = z.object({
  enabled: z.boolean().default(true),
  /** Off: only customers who join earn points. */
  autoEnroll: z.boolean().default(true),
  earn: earnSchema.prefault({}),
  redeem: redeemSchema.prefault({}),
  levels: levelSchema.prefault({}),
  stacking: stackingSchema.prefault({}),
  birthday: occasionSchema.prefault({}),
  anniversary: occasionSchema.prefault({}),
  referral: referralSchema.prefault({}),
  messages: z.object({
    perWeek: z.number().int().min(1).max(50).default(3),
    expiryNoticeDays: z.number().int().min(1).max(90).default(14),
  }).prefault({}),
});

export type ProgramSettings = z.infer<typeof programSchema>;

/** A part that no longer fits falls back to its default without losing the rest. */
export function parseProgram(raw: unknown): ProgramSettings {
  const saved = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const whole = programSchema.safeParse(saved);
  if (whole.success) return whole.data;
  const valid = Object.entries(programSchema.shape).filter(([key, schema]) => key in saved && schema.safeParse(saved[key]).success);
  return programSchema.parse(Object.fromEntries(valid.map(([key]) => [key, saved[key]])));
}

export const ENTRY_TYPES = {
  OPENING: "Opening balance",
  EARNED: "Earned",
  REDEEMED: "Redeemed",
  RESERVED: "Reserved",
  RELEASED: "Released",
  EXPIRED: "Expired",
  REFUNDED: "Returned",
  REVERSED: "Reversed",
  REFERRAL_BONUS: "Referral bonus",
  BIRTHDAY_BONUS: "Birthday bonus",
  CAMPAIGN_BONUS: "Bonus",
  MOVED: "Moved between branches",
  ADJUSTMENT: "Manual adjustment",
} as const;
export type EntryType = keyof typeof ENTRY_TYPES;

/** Points given to customers, as opposed to points moving back from a reservation. */
export const ISSUING_TYPES: EntryType[] = ["EARNED", "REFERRAL_BONUS", "BIRTHDAY_BONUS", "CAMPAIGN_BONUS"];
