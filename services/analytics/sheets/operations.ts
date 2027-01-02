import "server-only";
import { Prisma } from "@prisma/client";
import { growth } from "@/lib/analytics/growth";
import { openHours } from "@/lib/analytics/heatmap";
import { staffHours } from "@/lib/analytics/shifts";
import { col, count, kpi, money, share, sheet, type Notice, type Row, type Sheet } from "@/lib/analytics/sheet";
import { parseWorkProfile } from "@/lib/employee";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { startOfDay } from "@/lib/finance/period";
import { formatQuantity, round } from "@/lib/inventory/units";
import { summarizeDeliveries } from "@/lib/delivery/stats";
import { prisma } from "@/lib/prisma";
import { ROLE_LABELS } from "@/lib/rbac";
import { cxReady } from "@/services/cx/ready";
import { deliveryFacts, getAnalytics } from "@/services/delivery/analytics.service";
import { deliveryReady } from "@/services/delivery/ready";
import { profitOf } from "../books.service";
import { grainFor, timeline } from "@/lib/analytics/buckets";
import { IS_ORDER, IS_SOLD, salesRows, SOLD_AT, type Range } from "../facts.service";
import type { Scope, Sees } from "../context";

const signed = Prisma.sql`SIGN(s.quantity) * s.cost`;
const VALUED = Prisma.sql`s.type NOT IN ('RESERVATION', 'RELEASE', 'TRANSFER')`;

/** Stock value now, and at an earlier moment by undoing every movement since then. */
export async function stockValues(restaurantId: string, at: Date) {
  const [[now], [since]] = await Promise.all([
    prisma.$queryRaw<{ value: number }[]>`SELECT COALESCE(SUM(remaining * "unitCost"), 0)::float8 AS value FROM "IngredientBatch" WHERE "restaurantId" = ${restaurantId}`,
    prisma.$queryRaw<{ value: number }[]>`SELECT COALESCE(SUM(${signed}), 0)::float8 AS value FROM "StockMovement" s WHERE s."restaurantId" = ${restaurantId} AND ${VALUED} AND s."createdAt" >= ${at}`,
  ]);
  return { now: roundMoney(now.value), then: roundMoney(now.value - since.value) };
}

interface UseRow { id: string; name: string; unit: string; used: number; usedCost: number; waste: number; wasteCost: number; counted: number; countedCost: number; other: number; bought: number; boughtCost: number; onHand: number; value: number; averageCost: number; lastUsed: Date | null }

/** Per ingredient: what recipes took, what was thrown away, and what a stock count found missing. */
export const ingredientUse = (restaurantId: string, range: Range) => prisma.$queryRaw<UseRow[]>`
  SELECT i.id, i.name, i."baseUnit" AS unit, i."averageCost"::float8 AS "averageCost",
    COALESCE(-m.used, 0)::float8 AS used, COALESCE(m."usedCost", 0)::float8 AS "usedCost", COALESCE(-m.waste, 0)::float8 AS waste, COALESCE(m."wasteCost", 0)::float8 AS "wasteCost",
    COALESCE(-m.counted, 0)::float8 AS counted, COALESCE(m."countedCost", 0)::float8 AS "countedCost", COALESCE(-m.other, 0)::float8 AS other, COALESCE(m.bought, 0)::float8 AS bought, COALESCE(m."boughtCost", 0)::float8 AS "boughtCost",
    COALESCE(b."onHand", 0)::float8 AS "onHand", COALESCE(b.value, 0)::float8 AS value, m."lastUsed"
  FROM "Ingredient" i
  LEFT JOIN (
    SELECT s."ingredientId", SUM(s.quantity) FILTER (WHERE s.type = 'CONSUMPTION') AS used, SUM(-${signed}) FILTER (WHERE s.type = 'CONSUMPTION') AS "usedCost",
      SUM(s.quantity) FILTER (WHERE s.type = 'WASTAGE') AS waste, SUM(-${signed}) FILTER (WHERE s.type = 'WASTAGE') AS "wasteCost",
      SUM(s.quantity) FILTER (WHERE s.type = 'CORRECTION') AS counted, SUM(-${signed}) FILTER (WHERE s.type = 'CORRECTION') AS "countedCost", SUM(s.quantity) FILTER (WHERE s.type = 'STOCK_OUT') AS other,
      SUM(s.quantity) FILTER (WHERE s.type IN ('PURCHASE', 'PURCHASE_RETURN')) AS bought, SUM(${signed}) FILTER (WHERE s.type IN ('PURCHASE', 'PURCHASE_RETURN')) AS "boughtCost", MAX(s."createdAt") FILTER (WHERE s.type = 'CONSUMPTION') AS "lastUsed"
    FROM "StockMovement" s WHERE s."restaurantId" = ${restaurantId} AND s."createdAt" >= ${range.start} AND s."createdAt" < ${range.end} GROUP BY 1
  ) m ON m."ingredientId" = i.id
  LEFT JOIN (SELECT "ingredientId", SUM(remaining) AS "onHand", SUM(remaining * "unitCost") AS value FROM "IngredientBatch" WHERE "restaurantId" = ${restaurantId} GROUP BY 1) b ON b."ingredientId" = i.id
  WHERE i."restaurantId" = ${restaurantId} ORDER BY i.name`;

export async function inventorySheet(scope: Scope, sees: Sees): Promise<Sheet> {
  const { restaurantId, window, profile, now } = scope;
  const [rows, before, start, end, wasted, expired, reasons] = await Promise.all([
    ingredientUse(restaurantId, window), ingredientUse(restaurantId, window.previous), stockValues(restaurantId, window.start), stockValues(restaurantId, window.end),
    prisma.$queryRaw<{ day: string; cost: number }[]>`SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${profile.timezone}, 'YYYY-MM-DD') AS day, SUM(cost)::float8 AS cost FROM "Wastage" WHERE "restaurantId" = ${restaurantId} AND "createdAt" >= ${window.start} AND "createdAt" < ${window.end} GROUP BY 1`,
    prisma.ingredientBatch.findMany({ where: { restaurantId, remaining: { gt: 0 }, expiresAt: { not: null, lt: new Date(now.getTime() + 7 * 86_400_000) } }, include: { ingredient: { select: { name: true, baseUnit: true } } }, orderBy: { expiresAt: "asc" }, take: 100 }),
    prisma.wastage.groupBy({ by: ["reason"], where: { restaurantId, createdAt: { gte: window.start, lt: window.end } }, _sum: { cost: true }, _count: true }),
  ]);
  const sum = (list: UseRow[], key: "usedCost" | "wasteCost" | "countedCost" | "boughtCost" | "value") => sumMoney(list.map((r) => r[key]));
  const used = sum(rows, "usedCost"), average = (start.then + end.then) / 2;
  const elapsed = Math.max(1, Math.min(window.days, Math.ceil((Math.min(now.getTime(), window.end.getTime()) - window.start.getTime()) / 86_400_000)));
  const active = rows.filter((r) => r.used || r.waste || r.counted || r.other || r.bought || r.onHand);
  const costs = sees.costs;
  const quantity = (value: number, unit: string) => (value ? formatQuantity(round(value), unit) : "0");
  const variance = active.filter((r) => r.used || r.counted || r.other).map((r) => {
    const missing = r.counted, actual = r.used + missing + r.waste + r.other;
    const gap = percent(missing + r.other, r.used);
    return { r, missing, actual, gap, flagged: Math.abs(gap ?? (missing ? 100 : 0)) >= 5 };
  });
  return sheet({
    notices: [{ tone: "info", text: "A stock difference is a reason to check recipes, deliveries and unrecorded waste. It does not say who or what caused it." }],
    cards: [
      ...(costs ? [
        kpi("value", "Stock value now", "MONEY", end.now, "What is on the shelves today, at the price it was bought for.", { href: "/dashboard/inventory" }),
        kpi("used", "Ingredients used", "MONEY", used, "Cost of what orders took from stock.", { previous: sum(before, "usedCost") }),
        kpi("waste", "Food wastage", "MONEY", sum(rows, "wasteCost"), "Cost of stock written off as waste.", { previous: sum(before, "wasteCost"), lowerIsBetter: true, drill: { list: "wastage" } }),
        kpi("turnover", "Stock turnover", "NUMBER", average > 0 ? roundMoney(used / average) : null, "How many times the average stock was used up in this period."),
      ] : []),
      kpi("days", "Days the stock will last", "DAYS", used > 0 ? roundMoney(end.now / (used / elapsed)) : null, "Today's stock divided by the usual use per day in this period.", costs ? {} : { caution: "Average over all ingredients" }),
      kpi("expiring", "Batches expiring within 7 days", "NUMBER", expired.length, "Batches with stock left whose date is past or within a week.", { lowerIsBetter: true }),
      kpi("differences", "Ingredients with a stock difference", "NUMBER", variance.filter((v) => v.flagged && (v.missing || v.r.other)).length, "Counted stock differs from recorded use by 5% or more.", { lowerIsBetter: true }),
    ],
    charts: costs ? [
      { id: "waste", title: "Food wastage", type: "columns", unit: "MONEY", series: [{ key: "cost", label: "Wastage" }], rows: timeline(wasted, window, grainFor(window.days), { cost: (r) => r.cost }), empty: "No wastage was recorded in this period.", drill: { list: "wastage", param: grainFor(window.days) === "day" ? "day" : "bucket" } },
      { id: "reasons", title: "Reasons for waste", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Cost" }], rows: reasons.map((r) => ({ at: r.reason, label: r.reason, value: Number(r._sum.cost ?? 0) })).sort((a, b) => b.value - a.value), empty: "No wastage was recorded in this period." },
    ] : [],
    tables: [
      { id: "variance", title: "Expected against actual use", note: "Expected is what the recipes of served orders needed. Actual adds recorded waste, stock taken out and what a stock count found missing.", empty: "No ingredient use was recorded in this period.",
        columns: [col("name", "Ingredient"), col("expected", "Expected by recipes"), col("waste", "Recorded waste"), col("missing", "Difference found by counting"), col("actual", "Actual use"), share("gap", "Unexplained"), ...(costs ? [money("cost", "Value of difference")] : []), col("state", "Result")],
        rows: variance.map(({ r, missing, actual, gap, flagged }): Row => ({ id: r.id, name: r.name, expected: quantity(r.used, r.unit), waste: quantity(r.waste, r.unit), missing: quantity(missing + r.other, r.unit), actual: quantity(actual, r.unit), gap, ...(costs ? { cost: roundMoney(r.countedCost + r.other * r.averageCost) } : {}), state: flagged && (missing || r.other) ? "Please check" : "Fine" })).sort((a, b) => Math.abs(Number(b.gap ?? 0)) - Math.abs(Number(a.gap ?? 0))) },
      { id: "stock", title: "Ingredients", columns: [col("name", "Ingredient"), col("onHand", "On hand"), ...(costs ? [money("value", "Value"), money("usedCost", "Used"), share("change", "Change in use")] : []), col("days", "Lasts about", "DAYS"), col("state", "Movement")],
        rows: active.map((r): Row => ({ id: r.id, name: r.name, onHand: quantity(r.onHand, r.unit), ...(costs ? { value: roundMoney(r.value), usedCost: roundMoney(r.usedCost), change: growth(r.usedCost, before.find((b) => b.id === r.id)?.usedCost ?? 0).change } : {}), days: r.used > 0 ? roundMoney(r.onHand / (r.used / elapsed)) : null, state: r.used ? "In use" : r.onHand ? "Not used in this period" : "Empty" })), ...(costs ? { total: { value: sum(active, "value"), usedCost: used } } : {}) },
      { id: "expiry", title: "Expired and expiring soon", empty: "Nothing expires within the next seven days.", columns: [col("name", "Ingredient"), col("left", "Left"), col("date", "Expires", "DATE"), col("state", "State"), ...(costs ? [money("value", "Value")] : [])],
        rows: expired.map((b): Row => ({ id: b.id, name: b.ingredient.name, left: formatQuantity(Number(b.remaining), b.ingredient.baseUnit), date: b.expiresAt!.toISOString().slice(0, 10), state: b.expiresAt! < now ? "Expired" : "Expires soon", ...(costs ? { value: roundMoney(Number(b.remaining) * Number(b.unitCost)) } : {}) })) },
    ],
  });
}

export async function supplierSheet(scope: Scope): Promise<Sheet> {
  const { restaurantId, window } = scope;
  const [items, orders, before] = await Promise.all([
    prisma.$queryRaw<{ ingredientId: string; name: string; unit: string; supplier: string; quantity: number; price: number; at: Date }[]>`
      SELECT i.id AS "ingredientId", i.name, i."baseUnit" AS unit, s.name AS supplier, (p.quantity * p."unitFactor")::float8 AS quantity, (p."unitPrice" / NULLIF(p."unitFactor", 0))::float8 AS price, o."orderDate" AS at
      FROM "PurchaseOrderItem" p JOIN "PurchaseOrder" o ON o.id = p."purchaseOrderId" JOIN "Supplier" s ON s.id = o."supplierId" JOIN "Ingredient" i ON i.id = p."ingredientId"
      WHERE o."restaurantId" = ${restaurantId} AND o.status NOT IN ('DRAFT', 'AWAITING_APPROVAL', 'CANCELLED') AND p."unitPrice" > 0 AND o."orderDate" < ${window.end} AND o."orderDate" >= ${new Date(window.start.getTime() - 180 * 86_400_000)} ORDER BY o."orderDate"`,
    prisma.purchaseOrder.findMany({ where: { restaurantId, status: { notIn: ["DRAFT", "AWAITING_APPROVAL", "CANCELLED"] }, orderDate: { gte: window.start, lt: window.end } }, include: { supplier: { select: { id: true, name: true } }, items: { select: { quantity: true, received: true, rejected: true } } } }),
    prisma.purchaseOrder.aggregate({ where: { restaurantId, status: { notIn: ["DRAFT", "AWAITING_APPROVAL", "CANCELLED"] }, orderDate: { gte: window.previous.start, lt: window.previous.end } }, _sum: { total: true } }),
  ]);
  const big = (unit: string) => (unit === "g" ? { unit: "kg", factor: 1000 } : unit === "ml" ? { unit: "L", factor: 1000 } : { unit: "piece", factor: 1 });
  const inPeriod = items.filter((i) => i.at >= window.start);
  const prices = [...Map.groupBy(inPeriod, (i) => i.ingredientId)].map(([id, own]) => {
    const { unit, factor } = big(own[0].unit);
    const earlier = items.filter((i) => i.ingredientId === id && i.at < window.start).at(-1);
    const last = own.at(-1)!;
    const first = earlier ?? own[0];
    return { id, name: own[0].name, unit, before: roundMoney(first.price * factor), now: roundMoney(last.price * factor), change: growth(last.price, first.price).change ?? percent(last.price - first.price, first.price), spent: roundMoney(own.reduce((s, i) => s + i.quantity * i.price, 0)) };
  }).sort((a, b) => Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0));
  const compared = [...Map.groupBy(inPeriod, (i) => i.ingredientId)].flatMap(([id, own]) => {
    const { unit, factor } = big(own[0].unit);
    const each = [...Map.groupBy(own, (i) => i.supplier)].map(([supplier, list]) => ({ supplier, price: roundMoney((list.reduce((s, i) => s + i.quantity * i.price, 0) / list.reduce((s, i) => s + i.quantity, 0)) * factor), bought: list.reduce((s, i) => s + i.quantity, 0) }));
    if (each.length < 2) return [];
    const best = Math.min(...each.map((e) => e.price));
    return each.map((e) => ({ id: `${id}:${e.supplier}`, name: own[0].name, supplier: e.supplier, unit, price: e.price, bought: formatQuantity(e.bought, own[0].unit), above: percent(e.price - best, best) }));
  });
  const total = sumMoney(orders.map((o) => o.total));
  const suppliers = [...Map.groupBy(orders, (o) => o.supplier.id)].map(([id, own]) => {
    const items = own.flatMap((o) => o.items);
    const done = own.filter((o) => ["RECEIVED", "CLOSED"].includes(o.status));
    return { id, name: own[0].supplier.name, orders: own.length, total: sumMoney(own.map((o) => o.total)), share: percent(sumMoney(own.map((o) => o.total)), total), received: done.length, rejected: percent(items.reduce((s, i) => s + Number(i.rejected), 0), items.reduce((s, i) => s + Number(i.received) + Number(i.rejected), 0)) };
  }).sort((a, b) => b.total - a.total);
  return sheet({
    cards: [
      kpi("bought", "Purchases", "MONEY", total, "Confirmed purchase orders dated in this period. Buying stock is not a cost until it is used.", { previous: Number(before._sum.total ?? 0) }),
      kpi("suppliers", "Suppliers used", "NUMBER", suppliers.length, "Suppliers with at least one confirmed purchase order."),
      kpi("dearer", "Ingredients that got dearer", "NUMBER", prices.filter((p) => (p.change ?? 0) > 0).length, "The latest price is above the last price paid before this period.", { lowerIsBetter: true }),
    ],
    charts: [{ id: "suppliers", title: "Purchases by supplier", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Purchases" }], rows: suppliers.slice(0, 10).map((s) => ({ at: s.id, label: s.name, value: s.total })), empty: "No confirmed purchases in this period." }],
    tables: [
      { id: "suppliers", title: "Suppliers", empty: "No confirmed purchases in this period.", columns: [col("name", "Supplier"), count("orders", "Orders"), count("received", "Fully received"), money("total", "Purchases"), share("share", "Share"), share("rejected", "Rejected on delivery")], rows: suppliers, total: { orders: orders.length, total } },
      { id: "prices", title: "Price changes", note: "Compared in kg, litres or pieces, whatever pack was bought.", empty: "No ingredient was bought in this period.", columns: [col("name", "Ingredient"), col("unit", "Per"), money("before", "Price before"), money("now", "Latest price"), share("change", "Change"), money("spent", "Spent")], rows: prices },
      { id: "compare", title: "The same ingredient from different suppliers", note: "Average price before order discounts, tax and transport. Quality and payment terms are not part of it.", empty: "No ingredient was bought from more than one supplier in this period.", columns: [col("name", "Ingredient"), col("supplier", "Supplier"), col("unit", "Per"), money("price", "Average price"), col("bought", "Bought"), share("above", "Above the lowest")], rows: compared },
    ],
  });
}

export interface KitchenFacts { orders: number; average: number | null; median: number | null; timed: number; onTime: number; approval: number | null; serve: number | null }

/** Kitchen time runs from the approval of an order until it is ready. On time means within the longest cooking time set for its dishes. */
export async function kitchenFacts(restaurantId: string, range: Range): Promise<KitchenFacts> {
  const [row] = await prisma.$queryRaw<KitchenFacts[]>`
    SELECT COUNT(*)::int AS orders, AVG(cook)::float8 AS average, (percentile_cont(0.5) WITHIN GROUP (ORDER BY cook))::float8 AS median, COUNT(cook) FILTER (WHERE planned IS NOT NULL)::int AS timed, COUNT(*) FILTER (WHERE cook <= planned)::int AS "onTime",
      AVG(approval)::float8 AS approval, AVG(serve)::float8 AS serve
    FROM (
      SELECT EXTRACT(EPOCH FROM o."readyAt" - o."approvedAt") / 60 AS cook, EXTRACT(EPOCH FROM o."approvedAt" - o."createdAt") / 60 AS approval, CASE WHEN o."servedAt" >= o."readyAt" THEN EXTRACT(EPOCH FROM o."servedAt" - o."readyAt") / 60 END AS serve,
        (SELECT MAX(m."prepTimeMinutes") FROM "OrderItem" i JOIN "MenuItem" m ON m.id = i."menuItemId" WHERE i."orderId" = o.id) AS planned
      FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND o.status <> 'CANCELLED' AND o."readyAt" >= ${range.start} AND o."readyAt" < ${range.end} AND o."approvedAt" IS NOT NULL AND o."readyAt" > o."approvedAt"
    ) x`;
  return row;
}
const minutes = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);

export async function kitchenSheet(scope: Scope): Promise<Sheet> {
  const { restaurantId, window } = scope;
  const [now, before, stations, dishes, untimed, remade] = await Promise.all([
    kitchenFacts(restaurantId, window), kitchenFacts(restaurantId, window.previous),
    prisma.$queryRaw<{ id: string; name: string; portions: number; minutes: number | null; timed: number }[]>`
      SELECT COALESCE(k.id, 'none') AS id, COALESCE(k.name, 'No station') AS name, SUM(i.quantity)::int AS portions, AVG(EXTRACT(EPOCH FROM i."readyAt" - i."startedAt") / 60) FILTER (WHERE i."readyAt" > i."startedAt")::float8 AS minutes, COUNT(*) FILTER (WHERE i."readyAt" > i."startedAt")::int AS timed
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" LEFT JOIN "KitchenStation" k ON k.id = i."kitchenStationId" WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${SOLD_AT} >= ${window.start} AND ${SOLD_AT} < ${window.end} GROUP BY 1, 2 ORDER BY 3 DESC`,
    prisma.$queryRaw<{ id: string; name: string; portions: number; planned: number; minutes: number | null; timed: number; late: number }[]>`
      SELECT m.id, m.name, SUM(i.quantity)::int AS portions, m."prepTimeMinutes" AS planned, AVG(EXTRACT(EPOCH FROM i."readyAt" - i."startedAt") / 60)::float8 AS minutes, COUNT(*)::int AS timed, COUNT(*) FILTER (WHERE EXTRACT(EPOCH FROM i."readyAt" - i."startedAt") / 60 > m."prepTimeMinutes")::int AS late
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId" JOIN "MenuItem" m ON m.id = i."menuItemId" WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND i."readyAt" > i."startedAt" AND ${SOLD_AT} >= ${window.start} AND ${SOLD_AT} < ${window.end} GROUP BY 1, 2, 4 ORDER BY 5 DESC`,
    prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} >= ${window.start} AND ${SOLD_AT} < ${window.end} AND (o."readyAt" IS NULL OR o."approvedAt" IS NULL OR o."readyAt" <= o."approvedAt")`,
    (async () => ((await cxReady()) ? prisma.serviceRecovery.count({ where: { restaurantId, resultOrderId: { not: null }, createdAt: { gte: window.start, lt: window.end } } }) : null))(),
  ]);
  const portions = stations.reduce((s, r) => s + r.portions, 0);
  const notices: Notice[] = untimed[0].n ? [{ tone: "info", text: `${untimed[0].n} served orders have no kitchen times, for example quick sales at the till. They are left out of the times below.` }] : [];
  return sheet({
    notices,
    cards: [
      kpi("average", "Average preparation time", "MINUTES", minutes(now.average), "From approval until the whole order was ready.", { previous: minutes(before.average), lowerIsBetter: true }),
      kpi("median", "Middle preparation time", "MINUTES", minutes(now.median), "Half of the orders were quicker and half slower. A few very slow orders do not move it.", { previous: minutes(before.median), lowerIsBetter: true }),
      kpi("onTime", "Ready on time", "PERCENT", percent(now.onTime, now.timed), "Orders ready within the longest cooking time set for their dishes.", { previous: percent(before.onTime, before.timed) }),
      kpi("late", "Late orders", "NUMBER", now.timed - now.onTime, "Orders that took longer than the cooking time set for their dishes.", { previous: before.timed - before.onTime, lowerIsBetter: true, drill: { list: "late" } }),
      kpi("approval", "Waiting for approval", "MINUTES", minutes(now.approval), "From placing the order until staff approved it.", { previous: minutes(before.approval), lowerIsBetter: true }),
      kpi("serve", "Ready until served", "MINUTES", minutes(now.serve), "How long finished food waited before it was served or collected.", { previous: minutes(before.serve), lowerIsBetter: true }),
      kpi("remade", "Dishes made again", "NUMBER", remade, "Free replacement orders made after a complaint.", { lowerIsBetter: true }),
    ],
    charts: [{ id: "stations", title: "Portions by kitchen station", type: "bars", unit: "NUMBER", series: [{ key: "value", label: "Portions" }], rows: stations.map((s) => ({ at: s.id, label: s.name, value: s.portions })), empty: "No dishes were cooked in this period." }],
    tables: [
      { id: "stations", title: "Kitchen stations", empty: "No dishes were cooked in this period.", columns: [col("name", "Station"), count("portions", "Portions"), share("share", "Share of work"), col("minutes", "Average cooking time", "MINUTES"), count("timed", "Dishes with times")], rows: stations.map((s) => ({ ...s, share: percent(s.portions, portions), minutes: minutes(s.minutes) })) },
      { id: "dishes", title: "Cooking time by dish", note: "Only dishes that were started and finished on the kitchen screen.", empty: "No dish was started and finished on the kitchen screen in this period.", columns: [col("name", "Dish"), count("portions", "Portions"), col("planned", "Planned", "MINUTES"), col("minutes", "Average", "MINUTES"), count("late", "Slower than planned"), share("lateShare", "Slower")], rows: dishes.map((d) => ({ ...d, minutes: minutes(d.minutes), lateShare: percent(d.late, d.timed) })) },
    ],
  });
}

export async function staffSheet(scope: Scope, sees: Sees): Promise<Sheet> {
  const { restaurantId, window, profile, now } = scope;
  const [users, shifts, sales, requests, approvals, books] = await Promise.all([
    prisma.user.findMany({ where: { OR: [{ restaurantId }, { shifts: { some: { restaurantId } } }] }, select: { id: true, restaurantId: true, name: true, role: true, isActive: true, joinedAt: true, createdAt: true, workProfile: true, customRole: { select: { name: true } } }, orderBy: { name: "asc" } }),
    prisma.staffShift.findMany({ where: { restaurantId, clockInAt: { lt: window.end }, OR: [{ clockOutAt: null }, { clockOutAt: { gt: window.start } }] }, select: { userId: true, clockInAt: true, clockOutAt: true } }),
    salesRows(restaurantId, window, profile.timezone),
    prisma.$queryRaw<{ id: string; done: number; minutes: number | null }[]>`
      SELECT r."handledById" AS id, COUNT(*)::int AS done, AVG(EXTRACT(EPOCH FROM COALESCE(d."acknowledgedAt", r."resolvedAt") - r."createdAt") / 60)::float8 AS minutes
      FROM "ServiceRequest" r LEFT JOIN "ServiceRequestDetail" d ON d."serviceRequestId" = r.id WHERE r."restaurantId" = ${restaurantId} AND r."handledById" IS NOT NULL AND r."resolvedAt" IS NOT NULL AND r."createdAt" >= ${window.start} AND r."createdAt" < ${window.end} GROUP BY 1`,
    prisma.$queryRaw<{ id: string; orders: number; tables: number }[]>`
      SELECT o."approvedById" AS id, COUNT(*)::int AS orders, COUNT(DISTINCT o."diningSessionId")::int AS tables FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND o."approvedById" IS NOT NULL AND ${IS_SOLD} AND ${SOLD_AT} >= ${window.start} AND ${SOLD_AT} < ${window.end} GROUP BY 1`,
    sees.salaries ? profitOf(restaurantId, window, profile.timezone) : null,
  ]);
  const people = staffHours(users.map((u) => ({ id: u.id, since: u.joinedAt ?? u.createdAt, active: u.isActive, schedule: u.restaurantId === restaurantId ? parseWorkProfile(u.workProfile).schedule : null })), shifts, { from: window.from, to: window.to, start: window.start, end: window.end }, profile.timezone, now);
  const hours = people.reduce((s, p) => s + p.minutes, 0) / 60;
  const planned = people.reduce((s, p) => s + p.planned, 0), came = people.reduce((s, p) => s + p.attended, 0);
  const net = sumMoney(sales.map((r) => r.net));
  const all = requests.reduce((s, r) => s + r.done, 0);
  const wages = books?.pnl.labour ?? null;
  const rows = users.map((u): Row => {
    const p = people.find((x) => x.id === u.id)!, r = requests.find((x) => x.id === u.id), a = approvals.find((x) => x.id === u.id);
    return { id: u.id, name: u.name, role: u.customRole?.name ?? ROLE_LABELS[u.role] ?? u.role, hours: roundMoney(p.minutes / 60), overtime: roundMoney(p.overtime / 60), shifts: p.shifts, planned: p.planned || null, missed: p.planned ? p.missed : null, late: p.planned ? p.late : null, requests: r?.done ?? 0, response: minutes(r?.minutes ?? null), orders: a?.orders ?? 0, tables: a?.tables ?? 0 };
  }).filter((r) => Number(r.hours) || r.planned || Number(r.requests) || Number(r.orders));
  return sheet({
    notices: [{ tone: "info", text: "Compare people only within the same role and shift. Attendance uses the work schedule saved today, because earlier schedules are not kept. Nothing here leads to an automatic decision about anyone." }],
    cards: [
      kpi("active", "Active staff", "NUMBER", users.filter((u) => u.isActive && u.restaurantId === restaurantId).length, "Accounts that can sign in today."),
      kpi("hours", "Hours worked", "HOURS", roundMoney(hours), "Clocked time inside this period. Overlapping shifts of one person count once."),
      kpi("attendance", "Attendance", "PERCENT", percent(came, planned), "Scheduled days on which the person clocked in. People without a schedule are left out."),
      kpi("late", "Late arrivals", "NUMBER", planned ? people.reduce((s, p) => s + p.late, 0) : null, "Clocked in more than ten minutes after the scheduled start.", { lowerIsBetter: true }),
      kpi("overtime", "Overtime", "HOURS", roundMoney(people.reduce((s, p) => s + p.overtime, 0) / 60), "Time above eight hours a day.", { lowerIsBetter: true }),
      kpi("perHour", "Sales per hour worked", "MONEY", hours > 0 ? roundMoney(net / hours) : null, "Net sales divided by all clocked hours."),
      kpi("response", "Answer to a guest's request", "MINUTES", minutes(all ? requests.reduce((s, r) => s + (r.minutes ?? 0) * r.done, 0) / all : null), "From the request until somebody answered it.", { lowerIsBetter: true }),
      ...(sees.salaries ? [kpi("wages", "Payroll cost", "MONEY", wages, "Approved salaries and bonuses in the accounts, dated in this period.", { href: "/dashboard/finance/expenses" }), kpi("labour", "Labour cost", "PERCENT", percent(wages ?? 0, net), "Payroll cost as a share of net sales.", { lowerIsBetter: true })] : []),
    ],
    tables: [{ id: "staff", title: "Staff", note: "A blank means the person has no work schedule.", empty: "Nobody clocked in during this period.", columns: [col("name", "Name"), col("role", "Role"), col("hours", "Hours", "HOURS"), col("overtime", "Overtime", "HOURS"), count("shifts", "Shifts"), count("planned", "Planned days"), count("missed", "Missed"), count("late", "Late"), count("requests", "Requests done"), col("response", "Answered in", "MINUTES"), count("orders", "Orders approved"), count("tables", "Tables served")], rows, total: { hours: roundMoney(hours), requests: all } }],
  });
}

export async function deliverySheet(scope: Scope, sees: Sees): Promise<Sheet> {
  const { restaurantId, window, profile } = scope;
  if (!(await deliveryReady())) return sheet({ notices: [{ tone: "warning", text: "Delivery analytics needs a database update. Ask the owner to run pnpm db:deploy." }] });
  const [data, old, sales, held] = await Promise.all([
    getAnalytics(restaurantId, { period: "custom", from: window.from, to: window.to }), deliveryFacts(restaurantId, window.previous), salesRows(restaurantId, window, profile.timezone),
    prisma.riderCash.aggregate({ where: { restaurantId }, _sum: { amount: true } }),
  ]);
  const { summary: s } = data, before = summarizeDeliveries(old);
  const own = sales.filter((r) => r.channel === "DELIVERY");
  const pay = sees.profit || sees.delivery;
  const table = (id: string, title: string, rows: ((typeof data.zones)[number] & { id?: string })[], first: string) => ({
    id, title, empty: "No deliveries in this period.", columns: [col("name", first), count("total", "Orders"), count("delivered", "Delivered"), count("failed", "Failed"), share("onTime", "On time"), col("time", "Average time", "MINUTES"), col("km", "Average distance", "KM"), money("fees", "Delivery fees"), ...(pay ? [money("riderPay", "Rider pay"), money("margin", "Fees minus pay")] : [])],
    rows: rows.map((r): Row => ({ id: r.id ?? r.name, name: r.name, total: r.total, delivered: r.delivered, failed: r.failed, onTime: r.onTime, time: r.minutes.total, km: r.km, fees: r.fees, ...(pay ? { riderPay: r.riderPay, margin: r.margin } : {}) })),
  });
  return sheet({
    notices: data.capped ? [{ tone: "warning", text: "Only the latest 20,000 deliveries of this period are counted. Choose a shorter period for exact figures." }] : [],
    cards: [
      kpi("sales", "Delivery sales", "MONEY", sumMoney(own.map((r) => r.net)), "Net sales of delivery orders, with delivery fees. Cash a rider hands in later is the same sale and is not counted again.", { drill: { list: "orders", params: { channel: "DELIVERY" } } }),
      kpi("orders", "Delivery orders", "NUMBER", s.total, "Every delivery order placed in this period.", { previous: before.total }),
      kpi("fees", "Delivery fees", "MONEY", s.fees, "Charged to customers on delivered orders.", { previous: before.fees }),
      ...(pay ? [kpi("pay", "Rider pay", "MONEY", s.riderPay, "Earned by riders for these deliveries, without tips.", { previous: before.riderPay, lowerIsBetter: true }), kpi("margin", "Fees minus rider pay", "MONEY", s.margin, "Food cost, fuel and packaging are not part of this figure.", { previous: before.margin })] : []),
      kpi("onTime", "On time", "PERCENT", s.onTime, "Delivered by the time promised to the customer.", { previous: before.onTime }), kpi("time", "Average delivery time", "MINUTES", s.minutes.total, "From the order, or the kitchen time of a scheduled order, until delivery.", { previous: before.minutes.total, lowerIsBetter: true }),
      kpi("assign", "Time to find a rider", "MINUTES", s.minutes.assign, "From approval until a rider was assigned.", { previous: before.minutes.assign, lowerIsBetter: true }), kpi("km", "Average distance", "KM", s.km, "Restaurant to customer, where a location was known."),
      kpi("failed", "Failed deliveries", "NUMBER", s.failed, "Deliveries that could not be handed over.", { previous: before.failed, lowerIsBetter: true }), kpi("cancelled", "Cancelled deliveries", "NUMBER", s.cancelled, "Cancelled before they were delivered.", { previous: before.cancelled, lowerIsBetter: true }),
      ...(pay ? [kpi("held", "Cash with riders now", "MONEY", Number(held._sum.amount ?? 0), "Collected from customers and not handed in yet.", { href: "/dashboard/delivery" })] : []),
    ],
    charts: [
      { id: "days", title: "Delivery orders", type: "columns", unit: "NUMBER", series: [{ key: "delivered", label: "Delivered" }, { key: "failed", label: "Failed" }], rows: timeline(data.days, window, grainFor(window.days), { delivered: (d) => d.delivered, failed: (d) => d.failed }), empty: "No deliveries in this period." },
      { id: "failures", title: "Why deliveries failed", type: "bars", unit: "NUMBER", series: [{ key: "value", label: "Deliveries" }], rows: data.failures.map((f) => ({ at: f.reason, label: f.reason, value: f.count })), empty: "No failed deliveries in this period." },
    ],
    tables: [table("zones", "Delivery zones", data.zones, "Zone"), ...(sees.delivery || sees.staff ? [table("riders", "Riders", data.riders, "Rider")] : [])],
  });
}

export async function tableSheet(scope: Scope): Promise<Sheet> {
  const { restaurantId, window, profile, now } = scope;
  const until = new Date(Math.min(now.getTime(), window.end.getTime()));
  const [tables, visits, spent, bookings] = await Promise.all([
    prisma.table.findMany({ where: { restaurantId, isActive: true }, select: { id: true, number: true, zone: true, capacity: true, createdAt: true } }),
    prisma.$queryRaw<{ id: string; visits: number; guests: number; minutes: number | null; taken: number }[]>`
      SELECT s."tableId" AS id, COUNT(*)::int AS visits, COALESCE(SUM(s."guestCount"), 0)::int AS guests, AVG(EXTRACT(EPOCH FROM LEAST(s."closedAt", s."openedAt" + interval '6 hours') - s."openedAt") / 60) FILTER (WHERE s."closedAt" IS NOT NULL)::float8 AS minutes,
        SUM(EXTRACT(EPOCH FROM LEAST(COALESCE(s."closedAt", ${until}::timestamp), s."openedAt" + interval '6 hours', ${until}::timestamp) - GREATEST(s."openedAt", ${window.start}::timestamp)) / 60)::float8 AS taken
      FROM "DiningSession" s WHERE s."restaurantId" = ${restaurantId} AND s."mergedIntoId" IS NULL AND s."openedAt" >= ${window.start} AND s."openedAt" < ${window.end} GROUP BY 1`,
    prisma.$queryRaw<{ id: string; net: number; orders: number }[]>`SELECT o."tableId" AS id, SUM(o."totalAmount" - o."taxAmount")::float8 AS net, COUNT(*)::int AS orders FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND o."tableId" IS NOT NULL AND ${IS_SOLD} AND ${SOLD_AT} >= ${window.start} AND ${SOLD_AT} < ${window.end} GROUP BY 1`,
    prisma.tableBooking.findMany({ where: { restaurantId, reservedFor: { gte: window.start, lt: window.end } }, select: { status: true, reservedFor: true, partySize: true, updatedAt: true } }),
  ]);
  const openPerDay = openHours(profile.openingTime, profile.closingTime).size * 60;
  const elapsed = Math.max(0, Math.min(window.days, (until.getTime() - window.start.getTime()) / 86_400_000));
  const rows = tables.map((t) => {
    const v = visits.find((x) => x.id === t.id), m = spent.find((x) => x.id === t.id);
    const days = Math.max(0, Math.min(elapsed, (until.getTime() - Math.max(window.start.getTime(), startOfDay(t.createdAt.toISOString().slice(0, 10), profile.timezone).getTime())) / 86_400_000));
    return { id: t.id, name: `Table ${t.number}`, zone: t.zone, capacity: t.capacity, visits: v?.visits ?? 0, guests: v?.guests ?? 0, minutes: minutes(v?.minutes ?? null), taken: v?.taken ?? 0, open: days * openPerDay, occupancy: percent(Math.min(v?.taken ?? 0, days * openPerDay), days * openPerDay), net: roundMoney(m?.net ?? 0), orders: m?.orders ?? 0 };
  });
  const sum = (key: "visits" | "guests" | "taken" | "open" | "net", list = rows) => list.reduce((s, r) => s + r[key], 0);
  const past = bookings.filter((b) => b.reservedFor! < now);
  const seated = past.filter((b) => b.status === "SEATED").length, cancelled = past.filter((b) => b.status === "CANCELLED").length;
  const missed = past.length - seated - cancelled;
  const timed = rows.filter((r) => r.minutes !== null);
  return sheet({
    notices: sum("visits") ? [] : [{ tone: "info", text: "No table visits were recorded in this period. Occupancy is worked out only from recorded visits, never from how the tables look today." }],
    cards: [
      kpi("occupancy", "Table occupancy", "PERCENT", sum("visits") ? percent(Math.min(sum("taken"), sum("open")), sum("open")) : null, "Time tables were taken out of the time the restaurant was open."),
      kpi("visits", "Table visits", "NUMBER", sum("visits"), "Recorded visits. Joined tables count once."), kpi("turnover", "Visits per table and day", "NUMBER", rows.length && elapsed ? roundMoney(sum("visits") / rows.length / Math.max(1, elapsed)) : null, "How often a table was used again in a day."),
      kpi("stay", "Average visit", "MINUTES", timed.length ? minutes(timed.reduce((s, r) => s + r.minutes! * r.visits, 0) / timed.reduce((s, r) => s + r.visits, 0)) : null, "From opening to closing the table. Visits left open are cut off after six hours."),
      kpi("perTable", "Sales per table", "MONEY", rows.length ? roundMoney(sum("net") / rows.length) : null, "Table orders without tax, divided by all active tables."),
      kpi("bookings", "Reservations seated", "PERCENT", percent(seated, past.length), "Reservations of this period that were seated, out of those whose time has passed."), kpi("noShow", "Did not come", "PERCENT", percent(missed, past.length), "Reservations whose time has passed without being seated or cancelled.", { lowerIsBetter: true }),
    ],
    charts: [{ id: "zones", title: "Sales by seating area", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Sales" }], rows: [...Map.groupBy(rows, (r) => r.zone)].map(([zone, list]) => ({ at: zone, label: zone, value: roundMoney(sum("net", list)) })).sort((a, b) => b.value - a.value), empty: "No table orders in this period." }],
    tables: [
      { id: "tables", title: "Tables", empty: "There are no active tables.", columns: [col("name", "Table"), col("zone", "Area"), count("capacity", "Seats"), count("visits", "Visits"), count("guests", "Guests"), col("minutes", "Average visit", "MINUTES"), share("occupancy", "Occupied"), count("orders", "Orders"), money("net", "Sales")], rows: rows.sort((a, b) => b.net - a.net), total: { visits: sum("visits"), guests: sum("guests"), net: roundMoney(sum("net")) } },
      { id: "zones", title: "Seating areas", empty: "There are no active tables.", columns: [col("name", "Area"), count("tables", "Tables"), count("visits", "Visits"), share("occupancy", "Occupied"), money("net", "Sales"), money("perTable", "Sales per table")], rows: [...Map.groupBy(rows, (r) => r.zone)].map(([zone, list]) => ({ id: zone, name: zone, tables: list.length, visits: sum("visits", list), occupancy: percent(Math.min(sum("taken", list), sum("open", list)), sum("open", list)), net: roundMoney(sum("net", list)), perTable: roundMoney(sum("net", list) / list.length) })) },
    ],
  });
}
