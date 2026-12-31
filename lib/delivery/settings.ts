import { z } from "zod";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 11:00.");

export const hoursSchema = z.object({
  /** 0 is Sunday. */
  days: z.array(z.number().int().min(0).max(6)).min(1, "Choose at least one day.").transform((days) => [...new Set(days)].sort()),
  from: clock,
  to: clock,
}).refine((h) => h.from !== h.to, "Opening and closing time must differ.");

export type Hours = z.infer<typeof hoursSchema>;

const money = z.coerce.number().min(0).max(1_000_000);
const limit = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().positive().max(1_000_000).nullable());
const whole = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

export const PAYMENT_METHODS = ["CASH", "CARD", "BANK_TRANSFER", "APPLE_PAY", "GOOGLE_PAY", "EASYPAISA", "JAZZCASH"] as const;

export const deliverySettingsSchema = z.object({
  hours: hoursSchema.nullable().default(null),
  maxKm: limit.default(null),
  pricing: z.object({
    includedKm: z.coerce.number().min(0).max(500).default(0),
    perKm: money.default(0),
    minFee: limit.default(null),
    maxFee: limit.default(null),
    /** Fees are rounded up to a multiple of this. */
    roundTo: z.union([z.literal(1), z.literal(5), z.literal(10), z.literal(50)]).default(1),
  }).refine((p) => !p.minFee || !p.maxFee || p.minFee <= p.maxFee, "The smallest fee is higher than the largest.").prefault({}),
  outsideZones: z.enum(["REFUSE", "STANDARD_FEE"]).default("REFUSE"),
  requirePin: z.boolean().default(false),
  /** Roads are longer than a straight line; estimated distances are multiplied by this. */
  roadFactor: z.coerce.number().min(1).max(3).default(1.3),
  speedKmh: z.coerce.number().min(5).max(120).default(25),
  prepMinutes: whole(1, 240).default(20),
  assignment: z.object({
    mode: z.enum(["MANUAL", "SUGGESTED", "AUTO"]).default("SUGGESTED"),
    startAt: z.enum(["APPROVED", "PREPARING", "READY"]).default("PREPARING"),
    maxActive: whole(1, 20).default(3),
    acceptSeconds: whole(20, 3600).default(90),
    maxPickupKm: limit.default(null),
  }).prefault({}),
  money: z.object({
    earningsPaidBy: z.enum(["SETTLEMENT", "PAYROLL"]).default("SETTLEMENT"),
    netAllowed: z.boolean().default(false),
    /** A second person must approve each settlement. */
    approval: z.boolean().default(false),
    cashLimit: limit.default(null),
    payFailedTrips: z.boolean().default(false),
  }).prefault({}),
  gps: z.object({
    everySeconds: whole(5, 120).default(10),
    freshSeconds: whole(30, 1800).default(120),
    keepDays: whole(0, 90).default(7),
    customerSees: z.boolean().default(true),
  }).refine((g) => g.freshSeconds > g.everySeconds, "A position must stay fresh longer than the time between updates.").prefault({}),
  routing: z.enum(["ESTIMATE", "ROAD"]).default("ESTIMATE"),
  addressSearch: z.boolean().default(false),
  cod: z.object({ enabled: z.boolean().default(true), min: money.default(0), max: limit.default(null) })
    .refine((c) => !c.max || c.min <= c.max, "The smallest cash order is higher than the largest.").prefault({}),
  confirm: z.object({
    code: z.boolean().default(false),
    codeMinutes: whole(5, 720).default(60),
    maxTries: whole(3, 10).default(5),
    maxCodes: whole(1, 10).default(5),
    proof: z.enum(["NONE", "PHOTO", "SIGNATURE"]).default("NONE"),
    managerOverride: z.boolean().default(true),
    proofDays: whole(1, 730).default(90),
  }).prefault({}),
  schedule: z.object({
    enabled: z.boolean().default(false),
    leadMinutes: whole(15, 1440).default(60),
    maxDays: whole(1, 30).default(3),
    slotMinutes: z.union([z.literal(15), z.literal(30), z.literal(60), z.literal(120)]).default(30),
    perSlot: whole(1, 500).default(10),
  }).prefault({}),
  customer: z.object({
    guestCheckout: z.boolean().default(true),
    riderContact: z.boolean().default(true),
    emails: z.boolean().default(false),
    feedback: z.boolean().default(true),
  }).prefault({}),
});

export type DeliverySettingsData = z.infer<typeof deliverySettingsSchema>;

/** Saved settings win; a part that can no longer be read falls back to its default without losing the rest. */
export function parseDeliverySettings(saved: unknown): DeliverySettingsData {
  const whole = deliverySettingsSchema.safeParse(saved ?? {});
  if (whole.success) return whole.data;
  const raw = saved && typeof saved === "object" ? { ...(saved as Record<string, unknown>) } : {};
  for (const issue of whole.error.issues) delete raw[String(issue.path[0])];
  const rest = deliverySettingsSchema.safeParse(raw);
  return rest.success ? rest.data : deliverySettingsSchema.parse({});
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** `to` before `from` means the shift runs past midnight and belongs to the day it started. */
export function isOpenAt(hours: Hours | null, at: { day: number; minute: number }): boolean {
  if (!hours) return true;
  const [from, to] = [minutesOf(hours.from), minutesOf(hours.to)];
  if (from < to) return hours.days.includes(at.day) && at.minute >= from && at.minute < to;
  return (hours.days.includes(at.day) && at.minute >= from) || (hours.days.includes((at.day + 6) % 7) && at.minute < to);
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const describeHours = (hours: Hours | null) =>
  hours ? `${hours.days.length === 7 ? "Every day" : hours.days.map((d) => DAY[d]).join(", ")}, ${hours.from} to ${hours.to}` : "Always";
