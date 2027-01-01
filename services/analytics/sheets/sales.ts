import "server-only";
import { Prisma } from "@prisma/client";
import { CHANNELS, SOURCES, type Channel } from "@/lib/analytics/channels";
import { growth } from "@/lib/analytics/growth";
import { buildHeatmap, openHours, type HourPoint } from "@/lib/analytics/heatmap";
import { col, count, kpi, money, share, sheet, type Sheet } from "@/lib/analytics/sheet";
import { median } from "@/lib/analytics/sums";
import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { bucketOf, GRAINS, grainFor, timeline, type Grain } from "@/lib/analytics/buckets";
import { IS_ORDER, IS_SOLD, salesRows, SOLD_AT, zoned, type Range, type SalesRow } from "../facts.service";
import type { Scope } from "../context";

const total = (rows: readonly SalesRow[], key: "gross" | "discount" | "refund" | "net" | "tax" | "service" | "delivery") => sumMoney(rows.map((r) => r[key]));
const orders = (rows: readonly SalesRow[]) => rows.reduce((sum, r) => sum + r.orders, 0);
const average = (rows: readonly SalesRow[]) => (orders(rows) ? roundMoney(total(rows, "net") / orders(rows)) : null);
const METHOD: Record<string, string> = { CASH: "Cash", BANK_TRANSFER: "Bank transfer", CARD: "Card", APPLE_PAY: "Apple Pay", GOOGLE_PAY: "Google Pay", EASYPAISA: "Easypaisa", JAZZCASH: "JazzCash" };

export const salesOf = ({ restaurantId, window, profile }: Scope) =>
  Promise.all([salesRows(restaurantId, window, profile.timezone), salesRows(restaurantId, window.previous, profile.timezone)]);

const grainOf = (scope: Scope, asked: string | null): Grain => (asked && asked in GRAINS ? (asked as Grain) : grainFor(scope.window.days));

/** Items, cancellations and unpaid bills, which are not part of the sales rows. */
async function orderFacts(restaurantId: string, range: Range) {
  const [[items], [placed]] = await Promise.all([
    prisma.$queryRaw<{ items: number }[]>`SELECT COALESCE(SUM(i.quantity), 0)::int AS items FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} >= ${range.start} AND ${SOLD_AT} < ${range.end}`,
    prisma.$queryRaw<{ placed: number; cancelled: number; value: number }[]>`
      SELECT COUNT(*)::int AS placed, COUNT(*) FILTER (WHERE o.status = 'CANCELLED')::int AS cancelled, COALESCE(SUM(o."totalAmount") FILTER (WHERE o.status = 'CANCELLED'), 0)::float8 AS value
      FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND ${IS_ORDER} AND o."createdAt" >= ${range.start} AND o."createdAt" < ${range.end}`,
  ]);
  return { items: items.items, ...placed, cancelRate: percent(placed.cancelled, placed.placed) };
}

const groupTable = (id: string, title: string, rows: readonly SalesRow[], before: readonly SalesRow[], pick: (r: SalesRow) => string, names: Record<string, string>, param: string) => {
  const all = total(rows, "net");
  return {
    id, title, drill: { list: "orders", param }, columns: [col("name", title.replace("Sales by ", "").replace(/^./, (c) => c.toUpperCase())), count("orders", "Orders"), money("gross", "Gross sales"), money("discount", "Discounts"), money("refund", "Refunds"), money("net", "Net sales"), share("share", "Share"), share("change", "Change")],
    rows: Object.entries(names).flatMap(([key, name]) => {
      const own = rows.filter((r) => pick(r) === key), old = before.filter((r) => pick(r) === key);
      if (!own.length && !old.length) return [];
      const net = total(own, "net");
      return [{ id: key, name, orders: orders(own), gross: total(own, "gross"), discount: total(own, "discount"), refund: total(own, "refund"), net, share: percent(net, all), change: growth(net, total(old, "net")).change }];
    }).sort((a, b) => b.net - a.net),
    total: { orders: orders(rows), gross: total(rows, "gross"), discount: total(rows, "discount"), refund: total(rows, "refund"), net: all },
  };
};

export async function salesOverview(scope: Scope, query: URLSearchParams): Promise<Sheet> {
  const [rows, before] = await salesOf(scope);
  const grain = grainOf(scope, query.get("grain"));
  const line = timeline(rows, scope.window, grain, { net: (r) => r.net });
  const spark = line.map((l) => l.net);
  return sheet({
    cards: [
      kpi("gross", "Gross sales", "MONEY", total(rows, "gross"), "Food, service charge and delivery fees on served orders, before discounts and without tax.", { previous: total(before, "gross"), drill: { list: "orders" } }),
      kpi("net", "Net sales", "MONEY", total(rows, "net"), "Gross sales minus discounts and refunds. This is the figure every profit is based on.", { previous: total(before, "net"), spark, drill: { list: "orders" } }),
      kpi("orders", "Completed orders", "NUMBER", orders(rows), "Orders that were served. Cancelled, unserved and free replacement orders are left out.", { previous: orders(before), drill: { list: "orders" } }),
      kpi("average", "Average order value", "MONEY", average(rows), "Net sales divided by completed orders.", { previous: average(before) }),
      kpi("discount", "Discounts", "MONEY", total(rows, "discount"), "Every price reduction given on served orders.", { previous: total(before, "discount"), lowerIsBetter: true, drill: { list: "orders", params: { discounted: "1" } } }),
      kpi("refund", "Refunds", "MONEY", total(rows, "refund"), "Money returned for served orders, without tax, on the day it was returned.", { previous: total(before, "refund"), lowerIsBetter: true, drill: { list: "refunds" } }),
    ],
    charts: [
      { id: "trend", title: `${GRAINS[grain]} net sales`, type: "columns", unit: "MONEY", series: [{ key: "net", label: "Net sales" }], rows: line, drill: { list: "orders", param: grain === "day" ? "day" : "bucket" }, note: `Grouped on the ${scope.profile.timezone} calendar.` },
      { id: "hours", title: "Net sales by hour of day", type: "columns", unit: "MONEY", series: [{ key: "net", label: "Net sales" }], drill: { list: "orders", param: "hour" },
        rows: Array.from({ length: 24 }, (_, h) => ({ at: String(h), label: `${String(h).padStart(2, "0")}:00`, net: total(rows.filter((r) => r.hour === h), "net") })) },
    ],
    tables: [
      groupTable("channels", "Sales by order type", rows, before, (r) => r.channel, CHANNELS, "channel"),
      { ...groupTable("sources", "Sales by where it was ordered", rows, before, (r) => r.source, SOURCES, "source"), note: "The same orders as above, split a second way. Do not add the two tables together." },
      { id: "trend-table", title: `${GRAINS[grain]} figures`, columns: [col("name", "Period", "DATE"), count("orders", "Orders"), money("gross", "Gross sales"), money("discount", "Discounts"), money("refund", "Refunds"), money("net", "Net sales"), money("tax", "Tax")],
        rows: timeline(rows, scope.window, grain, { orders: (r) => r.orders, gross: (r) => r.gross, discount: (r) => r.discount, refund: (r) => r.refund, net: (r) => r.net, tax: (r) => r.tax }).map(({ at, ...r }) => ({ id: at, name: at, ...r })),
        total: { orders: orders(rows), gross: total(rows, "gross"), discount: total(rows, "discount"), refund: total(rows, "refund"), net: total(rows, "net"), tax: total(rows, "tax") } },
    ],
  });
}

export async function orderAnalytics(scope: Scope): Promise<Sheet> {
  const { restaurantId, window, profile } = scope;
  const [[rows, before], now, old, sizes, reasons] = await Promise.all([
    salesOf(scope), orderFacts(restaurantId, window), orderFacts(restaurantId, window.previous),
    prisma.$queryRaw<{ total: number }[]>`SELECT o."totalAmount"::float8 AS total FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} >= ${window.start} AND ${SOLD_AT} < ${window.end}`,
    prisma.$queryRaw<{ day: string; placed: number; cancelled: number }[]>`
      SELECT to_char(${zoned(Prisma.sql`o."createdAt"`, profile.timezone)}, 'YYYY-MM-DD') AS day, COUNT(*)::int AS placed, COUNT(*) FILTER (WHERE o.status = 'CANCELLED')::int AS cancelled
      FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND ${IS_ORDER} AND o."createdAt" >= ${window.start} AND o."createdAt" < ${window.end} GROUP BY 1`,
  ]);
  const grain = grainFor(window.days);
  const [bills, billsBefore] = [orders(rows), orders(before)];
  const steps = [0, 500, 1000, 2000, 3000, 5000, 10_000, Infinity];
  const refundRate = (list: SalesRow[]) => percent(total(list, "refund"), sumMoney([total(list, "gross"), -total(list, "discount")]));
  return sheet({
    cards: [
      kpi("orders", "Completed orders", "NUMBER", bills, "Orders that were served in this period.", { previous: billsBefore, drill: { list: "orders" } }),
      kpi("basket", "Average order value", "MONEY", average(rows), "Net sales divided by completed orders.", { previous: average(before) }),
      kpi("median", "Middle order value", "MONEY", sizes.length ? roundMoney(median(sizes.map((s) => s.total))!) : null, "Half of the bills were smaller and half larger. A few very large bills do not move it."),
      kpi("items", "Items per order", "NUMBER", bills ? roundMoney(now.items / bills) : null, "Portions sold divided by completed orders. A combo is one item.", { previous: billsBefore ? roundMoney(old.items / billsBefore) : null }),
      kpi("cancelled", "Cancellation rate", "PERCENT", now.cancelRate, "Cancelled orders out of every order placed in the period.", { previous: old.cancelRate, lowerIsBetter: true, drill: { list: "cancelled" } }),
      kpi("refunds", "Refund rate", "PERCENT", refundRate(rows), "Refunds as a share of sales after discounts.", { previous: refundRate(before), lowerIsBetter: true, drill: { list: "refunds" } }),
    ],
    charts: [
      { id: "orders", title: "Completed orders", type: "columns", unit: "NUMBER", series: [{ key: "orders", label: "Orders" }], rows: timeline(rows, window, grain, { orders: (r) => r.orders }), drill: { list: "orders", param: grain === "day" ? "day" : "bucket" } },
      { id: "cancelled", title: "Cancelled orders", type: "columns", unit: "NUMBER", series: [{ key: "cancelled", label: "Cancelled" }], rows: timeline(reasons, window, grain, { cancelled: (r) => r.cancelled }), empty: "No cancelled orders in this period." },
    ],
    tables: [
      { id: "sizes", title: "Bills by size", columns: [col("name", "Bill total"), count("orders", "Orders"), share("share", "Share"), money("total", "Billed, with tax")],
        rows: steps.slice(0, -1).map((from, i) => { const own = sizes.filter((s) => s.total >= from && s.total < steps[i + 1]); return { id: String(from), name: steps[i + 1] === Infinity ? `${from.toLocaleString("en-US")} and more` : `${from.toLocaleString("en-US")} to ${steps[i + 1].toLocaleString("en-US")}`, orders: own.length, share: percent(own.length, sizes.length), total: sumMoney(own.map((s) => s.total)) }; }) },
      { id: "cancellations", title: "Cancelled orders", note: "Counted on the day the order was placed. Cancelled orders never count as sales.", columns: [col("name", "What"), col("value", "Value", "NUMBER")],
        rows: [{ id: "placed", name: "Orders placed", value: now.placed }, { id: "cancelled", name: "Of these, cancelled", value: now.cancelled }, { id: "value", name: `Billed value of cancelled orders (${profile.currency})`, value: roundMoney(now.value) }] },
    ],
  });
}

async function paymentsOf(restaurantId: string, range: Range) {
  return prisma.$queryRaw<{ method: string; payments: number; taken: number; tips: number; refunded: number }[]>`
    SELECT p.method::text AS method, COUNT(*) FILTER (WHERE p.kind = 'IN')::int AS payments, COALESCE(SUM(p.amount) FILTER (WHERE p.kind = 'IN'), 0)::float8 AS taken, COALESCE(SUM(p.tip) FILTER (WHERE p.kind = 'IN'), 0)::float8 AS tips,
      COALESCE(SUM(p.amount + p.tip) FILTER (WHERE p.kind = 'OUT'), 0)::float8 AS refunded
    FROM (
      SELECT method, amount, "tipAmount" AS tip, 'IN' AS kind, "createdAt" AS at FROM "Payment" WHERE "restaurantId" = ${restaurantId} AND status IN ('SUCCEEDED', 'REFUNDED')
      UNION ALL SELECT method, amount, "tipAmount", 'OUT', "updatedAt" FROM "Payment" WHERE "restaurantId" = ${restaurantId} AND status = 'REFUNDED'
      ${(await import("@/services/cx/ready").then((m) => m.cxReady())) ? Prisma.sql`UNION ALL SELECT p.method, f.amount, 0, 'OUT', f."createdAt" FROM "PaymentRefund" f JOIN "Payment" p ON p.id = f."paymentId" WHERE f."restaurantId" = ${restaurantId}` : Prisma.empty}
    ) p WHERE p.at >= ${range.start} AND p.at < ${range.end} GROUP BY 1 ORDER BY 1`;
}

export async function paymentAnalysis(scope: Scope): Promise<Sheet> {
  const { restaurantId, window } = scope;
  const [now, old, open] = await Promise.all([
    paymentsOf(restaurantId, window), paymentsOf(restaurantId, window.previous),
    prisma.$queryRaw<{ orders: number; due: number }[]>`
      SELECT COUNT(*)::int AS orders, COALESCE(SUM(due), 0)::float8 AS due FROM (
        SELECT o."totalAmount" - COALESCE((SELECT SUM(p.amount) FROM "Payment" p WHERE p."orderId" = o.id AND p.status IN ('SUCCEEDED', 'REFUNDED')), 0) AS due
        FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${SOLD_AT} >= ${window.start} AND ${SOLD_AT} < ${window.end}) x WHERE due > 0.01`,
  ]);
  const sum = (list: typeof now, key: "taken" | "tips" | "refunded") => sumMoney(list.map((r) => r[key]));
  const taken = sum(now, "taken");
  const names = [...now].sort((a, b) => b.taken - a.taken);
  return sheet({
    notices: [{ tone: "info", text: "This is money received, with tax. It is not the same as sales: a bill can be paid on another day." }],
    cards: [
      kpi("taken", "Money received", "MONEY", taken, "Bills paid in this period, with tax and without tips.", { previous: sum(old, "taken"), drill: { list: "payments" } }),
      kpi("back", "Money returned", "MONEY", sum(now, "refunded"), "Refunds paid out in this period, with tax and tips.", { previous: sum(old, "refunded"), lowerIsBetter: true, drill: { list: "refunds" } }),
      kpi("tips", "Tips", "MONEY", sum(now, "tips"), "Held for staff. Tips are never counted as sales.", { previous: sum(old, "tips") }),
      kpi("unpaid", "Not paid yet", "MONEY", roundMoney(open[0].due), `${open[0].orders} served order${open[0].orders === 1 ? "" : "s"} of this period still have money to collect.`, { lowerIsBetter: true }),
    ],
    charts: [{ id: "methods", title: "Money received by method", type: "bars", unit: "MONEY", series: [{ key: "value", label: "Received" }], rows: names.map((r) => ({ at: r.method, label: METHOD[r.method] ?? r.method, value: roundMoney(r.taken) })), drill: { list: "payments", param: "method" } }],
    tables: [{ id: "methods-table", title: "Payment methods", drill: { list: "payments", param: "method" }, columns: [col("name", "Method"), count("payments", "Payments"), money("taken", "Received"), share("share", "Share"), money("tips", "Tips"), money("refunded", "Returned"), money("net", "Kept"), share("change", "Change")],
      rows: names.map((r) => ({ id: r.method, name: METHOD[r.method] ?? r.method, payments: r.payments, taken: roundMoney(r.taken), share: percent(r.taken, taken), tips: roundMoney(r.tips), refunded: roundMoney(r.refunded), net: roundMoney(r.taken + r.tips - r.refunded), change: growth(r.taken, old.find((o) => o.method === r.method)?.taken ?? 0).change })),
      total: { payments: names.reduce((s, r) => s + r.payments, 0), taken, tips: sum(now, "tips"), refunded: sum(now, "refunded"), net: sumMoney([taken, sum(now, "tips"), -sum(now, "refunded")]) } }],
  });
}

export const HEAT_METRICS = {
  sales: { label: "Net sales", unit: "MONEY" }, orders: { label: "Completed orders", unit: "NUMBER" }, customers: { label: "Guests seated", unit: "NUMBER" }, kitchen: { label: "Portions cooked", unit: "NUMBER" },
  tables: { label: "Tables in use", unit: "NUMBER" }, delivery: { label: "Delivery orders placed", unit: "NUMBER" }, requests: { label: "Service requests", unit: "NUMBER" },
} as const;
export type HeatMetric = keyof typeof HEAT_METRICS;

async function heatPoints({ restaurantId, window, profile }: Scope, metric: HeatMetric): Promise<HourPoint[]> {
  if (metric === "sales" || metric === "orders") {
    const rows = await salesRows(restaurantId, window, profile.timezone);
    return rows.map((r) => ({ weekday: new Date(`${r.day}T00:00:00Z`).getUTCDay(), hour: r.hour, value: metric === "sales" ? r.net : r.orders }));
  }
  const during = (at: Prisma.Sql) => Prisma.sql`${at} >= ${window.start} AND ${at} < ${window.end}`;
  const grouped = (at: Prisma.Sql, value: Prisma.Sql, from: Prisma.Sql) => prisma.$queryRaw<HourPoint[]>`
    SELECT EXTRACT(DOW FROM ${zoned(at, profile.timezone)})::int AS weekday, EXTRACT(HOUR FROM ${zoned(at, profile.timezone)})::int AS hour, COALESCE(${value}, 0)::float8 AS value FROM ${from} AND ${during(at)} GROUP BY 1, 2`;
  if (metric === "customers") return grouped(Prisma.sql`s."openedAt"`, Prisma.sql`SUM(COALESCE(s."guestCount", 1))`, Prisma.sql`"DiningSession" s WHERE s."restaurantId" = ${restaurantId} AND s."mergedIntoId" IS NULL`);
  if (metric === "kitchen") return grouped(Prisma.sql`COALESCE(i."startedAt", o."approvedAt", o."createdAt")`, Prisma.sql`SUM(i.quantity)`, Prisma.sql`"OrderItem" i JOIN "Order" o ON o.id = i."orderId" WHERE o."restaurantId" = ${restaurantId} AND o.status <> 'CANCELLED'`);
  if (metric === "delivery") return grouped(Prisma.sql`o."createdAt"`, Prisma.sql`COUNT(*)`, Prisma.sql`"Order" o WHERE o."restaurantId" = ${restaurantId} AND o."orderType" = 'DELIVERY' AND o.status <> 'CANCELLED'`);
  if (metric === "requests") return grouped(Prisma.sql`r."createdAt"`, Prisma.sql`COUNT(*)`, Prisma.sql`"ServiceRequest" r WHERE r."restaurantId" = ${restaurantId}`);
  // A visit counts in every hour the table was taken, from what was recorded then and not from the table's state today.
  return prisma.$queryRaw<HourPoint[]>`
    SELECT EXTRACT(DOW FROM h)::int AS weekday, EXTRACT(HOUR FROM h)::int AS hour, COUNT(DISTINCT (s."tableId", h))::float8 AS value
    FROM "DiningSession" s CROSS JOIN LATERAL generate_series(date_trunc('hour', ${zoned(Prisma.sql`GREATEST(s."openedAt", ${window.start}::timestamp)`, profile.timezone)}), ${zoned(Prisma.sql`LEAST(COALESCE(s."closedAt", now() AT TIME ZONE 'UTC'), s."openedAt" + interval '6 hours', ${window.end}::timestamp - interval '1 second')`, profile.timezone)}, interval '1 hour') AS h
    WHERE s."restaurantId" = ${restaurantId} AND s."openedAt" < ${window.end} AND COALESCE(s."closedAt", now() AT TIME ZONE 'UTC') > ${window.start} AND s."mergedIntoId" IS NULL GROUP BY 1, 2`;
}

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const clock = (h: number) => `${String(h).padStart(2, "0")}:00`;

export async function peakHours(scope: Scope, query: URLSearchParams): Promise<Sheet> {
  const asked = query.get("metric") ?? "";
  const metric: HeatMetric = asked in HEAT_METRICS ? (asked as HeatMetric) : "sales";
  const { label, unit } = HEAT_METRICS[metric];
  const open = openHours(scope.profile.openingTime, scope.profile.closingTime);
  const map = buildHeatmap(await heatPoints(scope, metric), scope.window, open);
  const hours = map.hours.filter((h) => h.open || h.value > 0).map((h) => h.hour);
  const first = Number(scope.profile.openingTime?.split(":")[0] ?? 0);
  // The day starts at opening time, so hours after midnight follow the evening they belong to.
  hours.sort((a, b) => ((a - first + 24) % 24) - ((b - first + 24) % 24));
  const text = (entry: { label: string; value: number } | null) => entry?.label ?? "Not enough data";
  return sheet({
    notices: [{ tone: "info", text: `Average per weekday, so a period with five Fridays is not misleading. Hours outside ${scope.profile.openingTime ?? "?"} to ${scope.profile.closingTime ?? "?"} appear only if something happened in them. After midnight counts on the new calendar day, as in Finance.` }],
    cards: [
      kpi("busyDay", "Busiest day", unit, map.busiestDay?.value ?? null, "The weekday with the highest average.", { text: text(map.busiestDay) }),
      kpi("quietDay", "Quietest day", unit, map.quietestDay?.value ?? null, "The weekday with the lowest average.", { text: text(map.quietestDay) }),
      kpi("busyHour", "Busiest hour", unit, map.busiestHour?.value ?? null, "The hour with the highest average over all days.", { text: map.busiestHour ? clock(map.busiestHour.hour) : "Not enough data" }),
      kpi("quietHour", "Quietest open hour", unit, map.quietestHour?.value ?? null, "Only hours when the restaurant is open are compared.", { text: map.quietestHour ? clock(map.quietestHour.hour) : "Not enough data" }),
      kpi("lunch", "Lunch rush, 12:00 to 16:00", unit, map.lunch, "Average per day between 12:00 and 16:00."),
      kpi("dinner", "Dinner rush, 19:00 to 23:00", unit, map.dinner, "Average per day between 19:00 and 23:00."),
      kpi("weekend", "Average weekend day", unit, map.weekend, "Average of a Saturday or Sunday."),
      kpi("weekday", "Average weekday", unit, map.weekdays, "Average of a day from Monday to Friday."),
    ],
    tables: [{
      id: "heat", title: `${label} by weekday and hour (totals)`, columns: [col("name", "Day"), ...hours.map((h) => col(`h${h}`, clock(h), unit)), col("total", "Total", unit)],
      rows: DAY_ORDER.map((d) => ({ id: String(d), name: DAY_NAMES[d], ...Object.fromEntries(hours.map((h) => [`h${h}`, map.totals[d][h]])), total: roundMoney(map.totals[d].reduce((a, b) => a + b, 0)) })),
      total: { ...Object.fromEntries(hours.map((h) => [`h${h}`, roundMoney(map.totals.reduce((a, row) => a + row[h], 0))])), total: map.total },
    }],
    extra: { metric, unit, label, hours, closed: hours.filter((h) => !open.has(h)), averages: map.averages, totals: map.totals, counts: map.counts, metrics: Object.entries(HEAT_METRICS).map(([key, m]) => ({ key, label: m.label })) },
  });
}

/** One day's closing figures, in the order a cashier checks them. */
export async function zReport(scope: Scope): Promise<Sheet> {
  const { restaurantId, window, profile } = scope;
  const [rows, payments, facts, sessions] = await Promise.all([
    salesRows(restaurantId, window, profile.timezone), paymentsOf(restaurantId, window), orderFacts(restaurantId, window),
    prisma.cashSession.findMany({ where: { restaurantId, closedAt: { gte: window.start, lt: window.end } }, orderBy: { closedAt: "asc" }, select: { id: true, cashierName: true, expected: true, counted: true, closedAt: true } }),
  ]);
  const [gross, discount, refund, net, tax] = (["gross", "discount", "refund", "net", "tax"] as const).map((k) => total(rows, k));
  const line = (id: string, name: string, value: number) => ({ id, name, value });
  const kept = sumMoney(payments.map((p) => p.taken + p.tips - p.refunded));
  return sheet({
    cards: [
      kpi("net", "Net sales", "MONEY", net, "Gross sales minus discounts and refunds."), kpi("orders", "Completed orders", "NUMBER", orders(rows), "Orders served."),
      kpi("kept", "Money kept", "MONEY", kept, "Payments and tips received, minus refunds paid out."), kpi("cancelled", "Cancelled orders", "NUMBER", facts.cancelled, "Orders cancelled, by the day they were placed.", { lowerIsBetter: true, drill: { list: "cancelled" } }),
    ],
    tables: [
      { id: "sales", title: "Sales", columns: [col("name", "Line"), money("value", "Amount")], rows: [line("gross", "Gross sales, without tax", gross), line("discount", "Discounts", -discount), line("refund", "Refunds", -refund), line("net", "Net sales", net), line("tax", "Tax on served orders", tax), line("service", "Service charge (inside gross sales)", total(rows, "service")), line("delivery", "Delivery fees (inside gross sales)", total(rows, "delivery"))] },
      { id: "channels", title: "By order type", columns: [col("name", "Order type"), count("orders", "Orders"), money("net", "Net sales")], rows: (Object.keys(CHANNELS) as Channel[]).map((c) => ({ id: c, name: CHANNELS[c], orders: orders(rows.filter((r) => r.channel === c)), net: total(rows.filter((r) => r.channel === c), "net") })), total: { orders: orders(rows), net } },
      { id: "money", title: "Money by method", columns: [col("name", "Method"), count("payments", "Payments"), money("taken", "Received"), money("tips", "Tips"), money("refunded", "Returned"), money("kept", "Kept")], empty: "No payments in this period.",
        rows: payments.map((p) => ({ id: p.method, name: METHOD[p.method] ?? p.method, payments: p.payments, taken: roundMoney(p.taken), tips: roundMoney(p.tips), refunded: roundMoney(p.refunded), kept: roundMoney(p.taken + p.tips - p.refunded) })), total: { payments: payments.reduce((s, p) => s + p.payments, 0), taken: sumMoney(payments.map((p) => p.taken)), tips: sumMoney(payments.map((p) => p.tips)), refunded: sumMoney(payments.map((p) => p.refunded)), kept } },
      { id: "drawers", title: "Cash drawers closed", empty: "No cash drawer was closed in this period.", columns: [col("name", "Opened by"), money("expected", "Expected"), money("counted", "Counted"), money("difference", "Difference")],
        rows: sessions.map((s) => ({ id: s.id, name: s.cashierName, expected: Number(s.expected ?? 0), counted: Number(s.counted ?? 0), difference: sumMoney([s.counted, -Number(s.expected ?? 0)]) })) },
    ],
  });
}

export async function comparisons(scope: Scope): Promise<Sheet> {
  const [now, before] = await salesOf(scope);
  const facts = await Promise.all([orderFacts(scope.restaurantId, scope.window), orderFacts(scope.restaurantId, scope.window.previous)]);
  const line = (id: string, name: string, a: number | null, b: number | null) => ({ id, name, now: a, before: b, ...(a === null || b === null ? { difference: null, change: null } : (({ difference, change }) => ({ difference, change }))(growth(a, b))) });
  const { window } = scope;
  const grain = grainFor(window.days);
  const [x, y] = [timeline(now, window, grain, { net: (r) => r.net }), timeline(before, window.previous, grain, { net: (r) => r.net })];
  return sheet({
    notices: [{ tone: "info", text: `${window.from} to ${window.to} against ${window.previous.from} to ${window.previous.to}${window.running ? ", up to the same time of the last day" : ""}. "New" means there was nothing to compare with.` }],
    charts: [{ id: "both", title: "Net sales, this period and the one before", type: "lines", unit: "MONEY", series: [{ key: "now", label: "This period" }, { key: "before", label: "Period before" }], rows: x.map((r, i) => ({ at: r.at, now: r.net, before: y[i]?.net ?? null })) }],
    tables: [
      { id: "compare", title: "Side by side", columns: [col("name", "Figure"), col("now", "This period", "NUMBER"), col("before", "Period before", "NUMBER"), col("difference", "Difference", "NUMBER"), share("change", "Change")], rows: [
        line("gross", "Gross sales", total(now, "gross"), total(before, "gross")), line("discount", "Discounts", total(now, "discount"), total(before, "discount")), line("refund", "Refunds", total(now, "refund"), total(before, "refund")), line("net", "Net sales", total(now, "net"), total(before, "net")),
        line("orders", "Completed orders", orders(now), orders(before)), line("average", "Average order value", average(now), average(before)), line("cancel", "Cancellation rate, %", facts[0].cancelRate, facts[1].cancelRate),
      ] },
      { id: "channels", title: "Net sales by order type", columns: [col("name", "Order type"), money("now", "This period"), money("before", "Period before"), money("difference", "Difference"), share("change", "Change")], rows: (Object.keys(CHANNELS) as Channel[]).map((c) => line(c, CHANNELS[c], total(now.filter((r) => r.channel === c), "net"), total(before.filter((r) => r.channel === c), "net"))) },
    ],
  });
}

export { average as averageOrder, orders as orderCount, total as salesTotal, orderFacts, bucketOf };
