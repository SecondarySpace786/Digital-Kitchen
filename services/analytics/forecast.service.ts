import "server-only";
import { Prisma } from "@prisma/client";
import { forecastDays, preparationPlan, type DayValue, type Need, type StockLevel } from "@/lib/analytics/forecast";
import { roundMoney } from "@/lib/finance/money";
import { addDays, localDay, startOfDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { recipeSummaries } from "@/services/inventory/recipe.service";
import { daysBetween } from "@/lib/analytics/buckets";
import type { Scope } from "./context";
import { portionsByDay } from "./dishes.service";
import { salesRows, zoned } from "./facts.service";
import { readSettings } from "./settings.service";

/** Enough for the eight weeks that are learned from and the eight weeks that are tested. */
const HISTORY = 180;

export const FORECASTS = { sales: "Net sales", orders: "Orders", delivery: "Delivery orders", tables: "Table visits" } as const;
export type ForecastKey = keyof typeof FORECASTS;

const series = (days: readonly string[], values: ReadonlyMap<string, number>): DayValue[] => days.map((day) => ({ day, value: roundMoney(values.get(day) ?? 0) }));

/** Everything a forecast learns from: whole days only, up to yesterday. */
async function historyOf(scope: Scope) {
  const { restaurantId, profile, now } = scope;
  const today = localDay(now, profile.timezone);
  const from = addDays(today, -HISTORY);
  const range = { start: startOfDay(from, profile.timezone), end: startOfDay(today, profile.timezone) };
  const [rows, visits, portions, settings] = await Promise.all([
    salesRows(restaurantId, range, profile.timezone),
    prisma.$queryRaw<{ day: string; visits: number }[]>`SELECT to_char(${zoned(Prisma.sql`s."openedAt"`, profile.timezone)}, 'YYYY-MM-DD') AS day, COUNT(*)::int AS visits FROM "DiningSession" s WHERE s."restaurantId" = ${restaurantId} AND s."mergedIntoId" IS NULL AND s."openedAt" >= ${range.start} AND s."openedAt" < ${range.end} GROUP BY 1`,
    portionsByDay(restaurantId, range, profile.timezone), readSettings(restaurantId),
  ]);
  const days = daysBetween(from, addDays(today, -1));
  const sum = (pick: (r: (typeof rows)[number]) => number) => { const map = new Map<string, number>(); for (const r of rows) map.set(r.day, (map.get(r.day) ?? 0) + pick(r)); return map; };
  return {
    today, days, rows, portions, settings, range,
    history: { sales: series(days, sum((r) => r.net)), orders: series(days, sum((r) => r.orders)), delivery: series(days, sum((r) => (r.channel === "DELIVERY" ? r.orders : 0))), tables: series(days, new Map(visits.map((v) => [v.day, v.visits]))) } satisfies Record<ForecastKey, DayValue[]>,
  };
}

/** Portions expected per dish over the coming days. A dish sold too rarely has no forecast of its own. */
export function dishForecasts(portions: readonly { day: string; id: string; portions: number }[], days: readonly string[], from: string, count: number, excluded: ReadonlySet<string>) {
  return [...Map.groupBy(portions, (p) => p.id)].map(([id, own]) => {
    const forecast = forecastDays(series(days, new Map(own.map((p) => [p.day, p.portions]))), from, count, excluded);
    const recent = own.filter((p) => p.day >= addDays(from, -28)).reduce((s, p) => s + p.portions, 0);
    return { id, forecast, recent, expected: forecast.enough ? Math.ceil(forecast.days.reduce((s, d) => s + d.value, 0) - 1e-6) : null };
  });
}

export async function forecastOf(scope: Scope, metric: ForecastKey, horizon: 1 | 7 | 30) {
  const h = await historyOf(scope);
  const { restaurantId, profile } = scope;
  const tomorrow = addDays(h.today, 1);
  const excluded = new Set(h.settings.forecast.excluded);
  const main = forecastDays(h.history[metric], tomorrow, horizon, excluded);
  // Today is still running, so it is shown as it stands and never used for learning.
  const start = startOfDay(h.today, profile.timezone);
  const [names, soFar, plan] = await Promise.all([
    prisma.menuItem.findMany({ where: { restaurantId }, select: { id: true, name: true, isAvailable: true } }), salesRows(restaurantId, { start, end: scope.now > start ? scope.now : start }, profile.timezone), planOf(scope, h, horizon, excluded),
  ]);
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: h.rows.filter((r) => r.hour === hour && r.day >= addDays(h.today, -56)).reduce((s, r) => s + r.orders, 0) }));
  const allHours = hours.reduce((s, x) => s + x.orders, 0);
  return {
    today: h.today, metric, horizon, forecast: main, excluded: h.settings.forecast.excluded,
    todaySoFar: metric === "orders" || metric === "sales" ? roundMoney(soFar.reduce((s, r) => s + (metric === "sales" ? r.net : r.orders), 0)) : null,
    history: h.history[metric].slice(-42),
    dishes: dishForecasts(h.portions, h.days, tomorrow, horizon, excluded).map((d) => ({ id: d.id, name: names.find((n) => n.id === d.id)?.name ?? "Removed dish", available: names.find((n) => n.id === d.id)?.isAvailable ?? false, expected: d.expected, recent: d.recent, wape: d.forecast.accuracy[d.forecast.method === "LAST_WEEK" ? "baseline" : "method"]?.wape ?? null, history: d.forecast.historyDays })).filter((d) => d.available).sort((a, b) => (b.expected ?? -1) - (a.expected ?? -1) || b.recent - a.recent),
    hours: hours.map((x) => ({ ...x, share: allHours ? Math.round((x.orders / allHours) * 1000) / 10 : 0 })), plan,
  };
}
export type ForecastView = Awaited<ReturnType<typeof forecastOf>>;

/** Ingredients for the expected dishes against the shelves. It only reads: nothing is bought, reserved or deducted. */
async function planOf(scope: Scope, h: Awaited<ReturnType<typeof historyOf>>, horizon: number, excluded: ReadonlySet<string>) {
  const { restaurantId, now, profile } = scope;
  const until = startOfDay(addDays(h.today, horizon + 1), profile.timezone);
  const [{ recipes }, ingredients, batches, incoming] = await Promise.all([
    recipeSummaries(restaurantId), prisma.ingredient.findMany({ where: { restaurantId, isActive: true }, select: { id: true, name: true, baseUnit: true, reserved: true, minimumStock: true, supplierId: true } }),
    prisma.ingredientBatch.findMany({ where: { restaurantId, remaining: { gt: 0 } }, select: { ingredientId: true, remaining: true, expiresAt: true } }),
    prisma.$queryRaw<{ id: string; quantity: number }[]>`
      SELECT p."ingredientId" AS id, SUM(GREATEST(p.quantity - p.received - p.rejected, 0) * p."unitFactor")::float8 AS quantity FROM "PurchaseOrderItem" p JOIN "PurchaseOrder" o ON o.id = p."purchaseOrderId"
      WHERE o."restaurantId" = ${restaurantId} AND o.status IN ('APPROVED', 'ORDERED', 'PARTIALLY_RECEIVED') GROUP BY 1`,
  ]);
  const expected = dishForecasts(h.portions, h.days, addDays(h.today, 1), horizon, excluded).filter((d) => d.expected);
  const needs: Need[] = expected.flatMap((d) => {
    const own = recipes.filter((r) => r.menuItemId === d.id && !r.modifierName && !r.isTemplate);
    const recipe = own.find((r) => !r.variantName) ?? own[0];
    return (recipe?.lines ?? []).map((l) => ({ ingredientId: l.ingredientId, name: ingredients.find((i) => i.id === l.ingredientId)?.name ?? "Ingredient", unit: l.baseUnit, perDish: l.quantity * (1 + recipe!.wastagePercent / 100), dish: recipe!.name, portions: d.expected! }));
  });
  const stock = new Map<string, StockLevel>(ingredients.map((i) => {
    const own = batches.filter((b) => b.ingredientId === i.id && (!b.expiresAt || b.expiresAt > now));
    const sum = (list: typeof own) => list.reduce((s, b) => s + Number(b.remaining), 0);
    const safety = Number(i.minimumStock ?? 0) * (1 + h.settings.forecast.safetyPercent / 100);
    return [i.id, { onHand: sum(own), reserved: Number(i.reserved), safety, incoming: incoming.find((x) => x.id === i.id)?.quantity ?? 0, expiring: sum(own.filter((b) => b.expiresAt && b.expiresAt < until)) }];
  }));
  const without = expected.filter((d) => !recipes.some((r) => r.menuItemId === d.id && !r.isTemplate && r.lines.length)).length;
  return { rows: preparationPlan(needs, stock).map((r) => ({ ...r, supplierId: ingredients.find((i) => i.id === r.ingredientId)?.supplierId ?? null })), dishes: expected.length, without };
}
