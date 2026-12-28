import "server-only";
import { resolvePeriod, PERIODS, type PeriodKey } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import type { Actor } from "@/services/inventory/context";

export { action, assertCan, id, money, optionalDate, optionalId, optionalText, positive, text } from "@/services/inventory/context";
export type { Actor, Resource } from "@/services/inventory/context";

export async function profileOf(actor: Actor) {
  return prisma.restaurant.findUniqueOrThrow({
    where: { id: actor.restaurantId },
    select: { name: true, currency: true, timezone: true },
  });
}

export async function periodOf(actor: Actor, query: URLSearchParams, fallback: PeriodKey = "this_month") {
  const profile = await profileOf(actor);
  const asked = query.get("period") as PeriodKey;
  const day = (name: string) => (/^\d{4}-\d{2}-\d{2}$/.test(query.get(name) ?? "") ? query.get(name)! : undefined);
  const period = resolvePeriod(PERIODS.includes(asked) ? asked : fallback, profile.timezone, { from: day("from"), to: day("to") });
  return { period, profile };
}
