import "server-only";
import type { z } from "zod";
import { can, seesPay } from "@/lib/access";
import { addDays, PERIODS, resolvePeriod, startOfDay, type PeriodKey } from "@/lib/finance/period";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { PermissionKey } from "@/lib/rbac";
import type { Actor } from "@/services/inventory/context";
import type { Range } from "./facts.service";

export { assertCan, id, optionalId, text } from "@/services/inventory/context";
export type { Actor } from "@/services/inventory/context";

export interface Act { permission: PermissionKey | null; run: (actor: Actor, body: unknown) => Promise<unknown> }
/** A change with checked input. `null` means everyone who may open the resource may do it. */
export const act = <S extends z.ZodType>(permission: PermissionKey | null, schema: S, run: (actor: Actor, input: z.infer<S>) => Promise<unknown>): Act => ({ permission, run: (actor, body) => run(actor, schema.parse(body)) });

/** One kind of analytics data and the changes it accepts. Any of the listed permissions opens it. */
export interface Resource {
  any: PermissionKey[];
  read: (actor: Actor, query: URLSearchParams) => Promise<unknown>;
  actions?: Record<string, Act>;
}
export const READERS: PermissionKey[] = ["reports.view", "finance.reports"];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const LONGEST = 1100;

export const daysIn = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

export interface Window extends Range {
  key: PeriodKey;
  from: string;
  to: string;
  days: number;
  /** The same number of days just before. A period still running is compared with the same part of the one before. */
  previous: Range & { from: string; to: string };
  running: boolean;
}

export function windowOf(key: PeriodKey, timeZone: string, custom: { from?: string; to?: string } = {}, now = new Date()): Window {
  const { from, to, start, end } = resolvePeriod(key, timeZone, custom, now);
  const days = daysIn(from, to);
  if (days < 1) throw new AppError("The start date must be before the end date.", 422, "BAD_PERIOD");
  if (days > LONGEST) throw new AppError("Choose at most three years.", 422, "BAD_PERIOD");
  const previousFrom = addDays(from, -days);
  const running = now > start && now < end;
  const previousStart = startOfDay(previousFrom, timeZone);
  return {
    key, from, to, start, end, days, running,
    previous: { from: previousFrom, to: addDays(from, -1), start: previousStart, end: running ? new Date(previousStart.getTime() + now.getTime() - start.getTime()) : start },
  };
}

export async function profileOf(restaurantId: string) {
  const { demoWorkspace, ...profile } = await prisma.restaurant.findUniqueOrThrow({
    where: { id: restaurantId }, select: { id: true, name: true, currency: true, timezone: true, openingTime: true, closingTime: true, createdAt: true, demoWorkspace: { select: { restaurantId: true } } },
  });
  return { ...profile, isDemo: !!demoWorkspace };
}
export type Profile = Awaited<ReturnType<typeof profileOf>>;

export interface Scope { actor: Actor; restaurantId: string; profile: Profile; window: Window; now: Date }

/** Everything a report needs to know: whose figures, for which days, on whose clock. */
export async function scopeOf(actor: Actor, query: URLSearchParams | Record<string, string>, fallback: PeriodKey = "this_month", now = new Date()): Promise<Scope> {
  const params = new URLSearchParams(query);
  const profile = await profileOf(actor.restaurantId);
  const asked = params.get("period") as PeriodKey;
  const day = (name: string) => (DAY.test(params.get(name) ?? "") ? params.get(name)! : undefined);
  const window = windowOf(PERIODS.includes(asked) ? asked : fallback, profile.timezone, { from: day("from"), to: day("to") }, now);
  return { actor, restaurantId: actor.restaurantId, profile, window, now };
}

export const heading = ({ profile, window, now }: Scope) => ({
  restaurant: profile.name, currency: profile.currency, timezone: profile.timezone, demo: profile.isDemo, updatedAt: now,
  period: { key: window.key, from: window.from, to: window.to, days: window.days, running: window.running }, previous: { from: window.previous.from, to: window.previous.to },
});

/** Who may see what. Pages, exports and scheduled reports all ask here. */
export const sees = (actor: Actor) => ({
  sales: can(actor, "reports.view") || can(actor, "finance.reports"),
  profit: can(actor, "finance.view") || can(actor, "finance.reports"),
  salaries: can(actor, "finance.reports") && seesPay(actor),
  costs: can(actor, "inventory.costs"),
  customers: can(actor, "customers.view"),
  complaints: can(actor, "complaints.view"),
  marketing: can(actor, "campaigns.manage"),
  delivery: can(actor, "delivery.manage"),
  stock: can(actor, "inventory.reports"),
  staff: can(actor, "staff.manage"),
});
export type Sees = ReturnType<typeof sees>;
