import { z } from "zod";
import { CHANNELS } from "./program";

/** Facts used for targeting. Complaints, staff notes and allergies are left out on purpose and must stay out. */
export interface CustomerFacts {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  /** Orders finished and paid. */
  orders: number;
  spend: number;
  average: number;
  firstOrderAt: Date | null;
  lastOrderAt: Date | null;
  joinedAt: Date;
  delivery: number;
  dineIn: number;
  takeaway: number;
  levelId: string | null;
  levelRank: number;
  topLevel: boolean;
  points: number;
  expiringPoints: number;
  /** 0 to 100, how far along the way to the next level. Null at the top. */
  nextLevelPercent: number | null;
  vouchers: number;
  daysToBirthday: number | null;
  language: string | null;
  suspended: boolean;
  consents: string[];
}

const range = { min: z.number().min(0).max(100_000_000).nullish(), max: z.number().min(0).max(100_000_000).nullish() };

export const FACT_FILTERS = {
  orders: { label: "Completed orders", unit: "orders" },
  daysSinceOrder: { label: "Days since last visit", unit: "days" },
  spend: { label: "Total eligible spending", unit: "money" },
  average: { label: "Average order value", unit: "money" },
  points: { label: "Available points", unit: "points" },
} as const;
export type FactFilter = keyof typeof FACT_FILTERS;

export const PRESETS = {
  NEW: "New Customers",
  FIRST_TIME: "First-Time Customers",
  RETURNING: "Returning Customers",
  REGULAR: "Regular Customers",
  HIGH_SPENDING: "High-Spending Customers",
  VIP: "VIP Customers",
  INACTIVE: "Inactive Customers",
  EXPIRING_POINTS: "Customers with Expiring Points",
  NEAR_UPGRADE: "Customers Near Membership Upgrade",
  BIRTHDAY: "Birthday Customers",
  HAS_REWARDS: "Customers with Available Rewards",
  DELIVERY: "Delivery Customers",
  DINE_IN: "Dine-In Customers",
  TAKEAWAY: "Takeaway Customers",
} as const;
export type Preset = keyof typeof PRESETS;

export const PRESET_HELP: Record<Preset, string> = {
  NEW: "First seen in the last 30 days",
  FIRST_TIME: "Exactly one completed order",
  RETURNING: "Two or more completed orders",
  REGULAR: "Five or more orders, and one in the last 60 days",
  HIGH_SPENDING: "Spent at least twice what an average customer does",
  VIP: "On the highest membership level",
  INACTIVE: "Has ordered before, but not in the last 30 days",
  EXPIRING_POINTS: "Points running out soon",
  NEAR_UPGRADE: "At least 80% of the way to the next level",
  BIRTHDAY: "Birthday in the next 30 days",
  HAS_REWARDS: "Holds a reward or voucher that is ready to use",
  DELIVERY: "Orders delivery more than anything else",
  DINE_IN: "Eats in more than anything else",
  TAKEAWAY: "Takes away more than anything else",
};

export const segmentRulesSchema = z.object({
  match: z.enum(["ALL", "ANY"]).default("ALL"),
  preset: z.enum(Object.keys(PRESETS) as [Preset, ...Preset[]]).nullish(),
  orders: z.object(range).optional(),
  daysSinceOrder: z.object(range).optional(),
  spend: z.object(range).optional(),
  average: z.object(range).optional(),
  points: z.object(range).optional(),
  levelIds: z.array(z.string().max(64)).max(20).optional(),
  languages: z.array(z.enum(["en", "roman", "ur"])).optional(),
  preferred: z.array(z.enum(CHANNELS)).optional(),
  /** Only customers who allow this kind of message. */
  consent: z.enum(["EMAIL", "WHATSAPP", "IN_APP"]).nullish(),
}).strict();
export type SegmentRules = z.infer<typeof segmentRulesSchema>;

const DAY = 86_400_000;
const daysSince = (date: Date | null, now: Date) => (date ? (now.getTime() - date.getTime()) / DAY : null);

export function preferredChannel(facts: Pick<CustomerFacts, "delivery" | "dineIn" | "takeaway">) {
  const ranked = [["DINE_IN", facts.dineIn], ["DELIVERY", facts.delivery], ["TAKEAWAY", facts.takeaway]] as const;
  const top = [...ranked].sort((a, b) => b[1] - a[1])[0];
  return top[1] ? top[0] : null;
}

function inPreset(preset: Preset, facts: CustomerFacts, now: Date, averageSpend: number): boolean {
  const last = daysSince(facts.lastOrderAt, now);
  switch (preset) {
    case "NEW": return daysSince(facts.joinedAt, now)! <= 30;
    case "FIRST_TIME": return facts.orders === 1;
    case "RETURNING": return facts.orders >= 2;
    case "REGULAR": return facts.orders >= 5 && last !== null && last <= 60;
    case "HIGH_SPENDING": return facts.spend > 0 && facts.spend >= averageSpend * 2;
    case "VIP": return facts.topLevel;
    case "INACTIVE": return last !== null && last >= 30;
    case "EXPIRING_POINTS": return facts.expiringPoints > 0;
    case "NEAR_UPGRADE": return facts.nextLevelPercent !== null && facts.nextLevelPercent >= 80;
    case "BIRTHDAY": return facts.daysToBirthday !== null && facts.daysToBirthday <= 30;
    case "HAS_REWARDS": return facts.vouchers > 0;
    default: return preferredChannel(facts) === preset;
  }
}

/** Everyone who matches. A rule left empty is not a condition; no rules at all means every customer. */
export function selectCustomers(all: CustomerFacts[], rules: SegmentRules, now: Date): CustomerFacts[] {
  const buyers = all.filter((c) => c.spend > 0);
  const averageSpend = buyers.length ? buyers.reduce((sum, c) => sum + c.spend, 0) / buyers.length : 0;
  const within = (value: number | null, limits: { min?: number | null; max?: number | null }) =>
    value !== null && (limits.min == null || value >= limits.min) && (limits.max == null || value <= limits.max);
  return all.filter((c) => {
    const checks: boolean[] = [];
    if (rules.preset) checks.push(inPreset(rules.preset, c, now, averageSpend));
    for (const key of Object.keys(FACT_FILTERS) as FactFilter[]) {
      const limits = rules[key];
      if (!limits || (limits.min == null && limits.max == null)) continue;
      checks.push(within(key === "daysSinceOrder" ? daysSince(c.lastOrderAt, now) : c[key], limits));
    }
    if (rules.levelIds?.length) checks.push(rules.levelIds.includes(c.levelId ?? ""));
    if (rules.languages?.length) checks.push((rules.languages as string[]).includes(c.language ?? "en"));
    if (rules.preferred?.length) checks.push((rules.preferred as string[]).includes(preferredChannel(c) ?? ""));
    if (rules.consent) checks.push(c.consents.includes(rules.consent));
    return !checks.length || (rules.match === "ANY" ? checks.some(Boolean) : checks.every(Boolean));
  });
}

/** Days until the next birthday. Someone born on 29 February is celebrated on the 28th in other years. */
export function daysUntil(month: number | null, day: number | null, today: { year: number; month: number; day: number }): number | null {
  if (!month || !day) return null;
  const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const on = (year: number) => Date.UTC(year, month - 1, month === 2 && day === 29 && !leap(year) ? 28 : day);
  const now = Date.UTC(today.year, today.month - 1, today.day);
  const next = on(today.year) >= now ? on(today.year) : on(today.year + 1);
  return Math.round((next - now) / DAY);
}
