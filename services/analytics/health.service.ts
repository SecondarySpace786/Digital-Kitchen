import "server-only";
import { healthScore, type HealthInput, type HealthKey, type HealthRules } from "@/lib/analytics/health";
import { growth } from "@/lib/analytics/growth";
import { ACCOUNT } from "@/lib/finance/accounts";
import { percent } from "@/lib/finance/money";
import { addDays, startOfDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import type { Scope } from "./context";
import { SOLD_AT, type Range } from "./facts.service";
import { measuresOf, type Measures } from "./measures.service";

type Uses = Awaited<ReturnType<typeof partsInUse>>;

/** Which parts of the app this restaurant uses. A part it does not use must not lower its score. */
async function partsInUse(restaurantId: string) {
  const [stock, delivery, wages, kitchen] = await Promise.all([
    prisma.inventorySettings.findUnique({ where: { restaurantId }, select: { enabled: true } }), prisma.order.findFirst({ where: { restaurantId, orderType: "DELIVERY" }, select: { id: true } }),
    prisma.expense.findFirst({ where: { restaurantId, categoryCode: { in: [ACCOUNT.salaries, ACCOUNT.bonuses] } }, select: { id: true } }), prisma.kitchenStation.findFirst({ where: { restaurantId }, select: { id: true } }),
  ]);
  return { stock: !!stock?.enabled, delivery: !!delivery, team: !!wages, kitchen: !!kitchen };
}

async function healthInputs(now: Measures, before: Measures, uses: Uses): Promise<Record<HealthKey, HealthInput>> {
  const [sales, old, profit, rating, waste, onTime, delivery] = await Promise.all([now.sales(), before.sales(), now.profit(), now.rating(), now.waste(), now.onTime(), now.delivery()]);
  const missing = (value: number | null, applies: boolean, note: string, off = "This part of the app is not used, so it does not count."): HealthInput => ({ value, applies, note: applies ? (value === null ? note : undefined) : off });
  return {
    sales: missing(old.orders ? growth(sales.net, old.net).change : null, true, "There are no sales in the period before to compare with."),
    profit: missing(profit.netSales > 0 && profit.cogs > 0 && profit.operatingExpenses > 0 ? percent(profit.operatingProfit, profit.netSales) : null, true, "Needs sales, ingredient costs and approved expenses in the period."),
    guests: missing(rating.reviews >= 3 ? rating.rating : null, true, "Needs at least three reviews in the period."),
    stock: missing(waste.used > 0 ? percent(waste.waste, waste.used) : null, uses.stock, "No ingredient use was recorded in the period."),
    team: missing(profit.labour > 0 && profit.netSales > 0 ? profit.labourPercent : null, uses.team, "No approved wages are recorded in the period.", "Wages are not recorded in the finance module, so this part does not count."),
    kitchen: missing(onTime, uses.kitchen, "No orders with kitchen times in the period."),
    delivery: missing(delivery?.onTime ?? null, uses.delivery, "No deliveries with a promised time in the period."),
  };
}

export async function healthOf(scope: Scope, rules: HealthRules) {
  const { restaurantId, window, profile } = scope;
  const [now, before] = [window, window.previous].map((range: Range) => measuresOf(restaurantId, range, profile.timezone));
  return healthScore(await healthInputs(now, before, await partsInUse(restaurantId)), rules);
}

/** The same calculation for each of the last six 30-day blocks since the first sale, worked out again from the records. */
export async function healthHistory(scope: Scope, rules: HealthRules, blocks = 6) {
  const { restaurantId, window, profile: { timezone } } = scope;
  const [uses, [first]] = await Promise.all([
    partsInUse(restaurantId),
    prisma.$queryRaw<{ at: Date | null }[]>`SELECT MIN(${SOLD_AT}) AS at FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND o.status IN ('SERVED', 'COMPLETED')`,
  ]);
  // One more block than is shown, because each is compared with the one before.
  const list = Array.from({ length: blocks + 1 }, (_, i) => {
    const to = addDays(window.to, -30 * i), from = addDays(to, -29);
    const range = { from, to, start: startOfDay(from, timezone), end: startOfDay(addDays(to, 1), timezone) };
    return { ...range, measures: measuresOf(restaurantId, range, timezone) };
  });
  const shown = list.slice(0, blocks).filter((block, i) => i === 0 || (first.at && block.end > first.at));
  const scores = await Promise.all(shown.map(async ({ from, to, measures }, i) => {
    const { score, coverage, state } = healthScore(await healthInputs(measures, list[i + 1].measures, uses), rules);
    return { from, to, score, coverage, state };
  }));
  return scores.reverse();
}
