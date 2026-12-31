import "server-only";
import { Prisma } from "@prisma/client";
import { can } from "@/lib/access";
import { CHANNELS, SOURCES, type Channel, type Source } from "@/lib/analytics/channels";
import { col, count, money, type Column, type Row } from "@/lib/analytics/sheet";
import { NotFoundError, ForbiddenError } from "@/lib/errors";
import { ACCOUNT, CHART_OF_ACCOUNTS } from "@/lib/finance/accounts";
import { addDays, startOfDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import type { PermissionKey } from "@/lib/rbac";
import { loyaltyReady } from "@/services/loyalty/ready";
import { READERS, scopeOf, type Actor, type Resource, type Scope } from "./context";
import { IS_ORDER, salesEvents, zoned, type Range } from "./facts.service";

const PAGE = 50;
interface Page { rows: Row[]; count: number; total?: Record<string, number> }
interface List { title: string; any: PermissionKey[]; columns: Column[]; note?: string; load: (scope: Scope, range: Range, query: URLSearchParams, skip: number) => Promise<Page> }

/** Narrows the period to the day or the longer stretch that was clicked in a chart. */
function rangeOf({ window, profile }: Scope, query: URLSearchParams): Range {
  const day = query.get("day"), bucket = query.get("bucket");
  const [from, to] = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? [day, day] : bucket ? stretchOf(bucket) : [null, null];
  if (!from || !to) return window;
  const [start, end] = [startOfDay(from, profile.timezone), startOfDay(addDays(to, 1), profile.timezone)];
  // An alert can point at a day outside the period on screen, so a clicked day stands on its own.
  return day ? { start, end } : { start: start > window.start ? start : window.start, end: end < window.end ? end : window.end };
}

export function stretchOf(bucket: string): [string, string] | [null, null] {
  const quarter = /^(\d{4}) Q([1-4])$/.exec(bucket);
  const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(bucket)) return [bucket, addDays(bucket, 6)];
  if (/^\d{4}-\d{2}$/.test(bucket)) return [`${bucket}-01`, lastDay(Number(bucket.slice(0, 4)), Number(bucket.slice(5)))];
  if (quarter) return [`${quarter[1]}-${String(Number(quarter[2]) * 3 - 2).padStart(2, "0")}-01`, lastDay(Number(quarter[1]), Number(quarter[2]) * 3)];
  if (/^\d{4}$/.test(bucket)) return [`${bucket}-01-01`, `${bucket}-12-31`];
  return [null, null];
}

const at = (column: Prisma.Sql, zone: string) => Prisma.sql`to_char(${zoned(column, zone)}, 'YYYY-MM-DD HH24:MI')`;
const and = (parts: (Prisma.Sql | false | null | "" | undefined)[]) => { const list = parts.filter((p): p is Prisma.Sql => !!p); return list.length ? Prisma.sql`AND ${Prisma.join(list, " AND ")}` : Prisma.empty; };
const METHODS = ["CASH", "BANK_TRANSFER", "CARD", "APPLE_PAY", "GOOGLE_PAY", "EASYPAISA", "JAZZCASH"];

/** Runs one query for the lines on the page and the sums of all lines, so a list always adds up to the figure it explains. */
async function paged(source: Prisma.Sql, sums: string[], order: string, skip: number): Promise<Page> {
  const [rows, [totals]] = await Promise.all([
    prisma.$queryRaw<Row[]>`WITH q AS (${source}) SELECT * FROM q ORDER BY ${Prisma.raw(order)} LIMIT ${PAGE} OFFSET ${skip}`,
    prisma.$queryRaw<Record<string, number>[]>`WITH q AS (${source}) SELECT COUNT(*)::int AS count ${sums.length ? Prisma.sql`, ${Prisma.join(sums.map((s) => Prisma.sql`COALESCE(SUM(${Prisma.raw(`"${s}"`)}), 0)::float8 AS ${Prisma.raw(`"${s}"`)}`))}` : Prisma.empty} FROM q`,
  ]);
  const { count: n, ...total } = totals;
  return { rows, count: n, ...(sums.length ? { total } : {}) };
}

const channelNames = (page: Page): Page => ({ ...page, rows: page.rows.map((r) => ({ ...r, channel: CHANNELS[r.channel as Channel] ?? r.channel, ...("source" in r ? { source: SOURCES[r.source as Source] ?? r.source } : {}) })) });

const stockList = (title: string, type: string, note?: string): List => ({
  title, any: ["inventory.costs"], note, columns: [col("at", "Time"), col("name", "Ingredient"), count("quantity", "Quantity"), col("unit", "Unit"), money("cost", "Value"), col("reason", "Reason"), col("by", "By")],
  load: ({ restaurantId, profile }, range, _, skip) => paged(Prisma.sql`
    SELECT s.id, ${at(Prisma.sql`s."createdAt"`, profile.timezone)} AS at, i.name, ABS(s.quantity)::float8 AS quantity, i."baseUnit" AS unit, -(SIGN(s.quantity) * s.cost)::float8 AS cost, COALESCE(s.reason, '') AS reason, COALESCE(s."userName", '') AS by
    FROM "StockMovement" s JOIN "Ingredient" i ON i.id = s."ingredientId" WHERE s."restaurantId" = ${restaurantId} AND s.type::text = ${type} AND s."createdAt" >= ${range.start} AND s."createdAt" < ${range.end}`, ["cost"], "at DESC, id", skip),
});

const LISTS: Record<string, List> = {
  orders: {
    title: "Orders", any: READERS, note: "Served orders and price corrections made on them. Refunds have their own list.", columns: [col("at", "Served"), col("number", "Order"), col("channel", "Order type"), col("source", "Ordered through"), money("gross", "Gross sales"), money("discount", "Discounts"), money("net", "Net sales")],
    load: async ({ restaurantId, profile }, range, query, skip) => {
      const hour = Number(query.get("hour") ?? -1), channel = query.get("channel"), source = query.get("source");
      return channelNames(await paged(Prisma.sql`
        SELECT e."orderId" || e.kind AS id, ${at(Prisma.sql`e.at`, profile.timezone)} AS at, o."orderNumber" || CASE WHEN e.kind = 'SALE' THEN '' ELSE ' (later discount)' END AS number, e.channel, e.source, e.gross::float8 AS gross, e.discount::float8 AS discount, (e.gross - e.discount)::float8 AS net
        FROM (${await salesEvents(restaurantId, range)}) e JOIN "Order" o ON o.id = e."orderId" WHERE e.kind <> 'REFUND' ${and([
          query.has("hour") && hour >= 0 && hour < 24 && Prisma.sql`EXTRACT(HOUR FROM ${zoned(Prisma.sql`e.at`, profile.timezone)})::int = ${hour}`, channel && channel in CHANNELS && Prisma.sql`e.channel = ${channel}`, source && source in SOURCES && Prisma.sql`e.source = ${source}`, query.get("discounted") === "1" && Prisma.sql`e.discount > 0`,
          query.has("weekday") && Prisma.sql`EXTRACT(DOW FROM ${zoned(Prisma.sql`e.at`, profile.timezone)})::int = ${Number(query.get("weekday")) || 0}`,
        ])}`, ["gross", "discount", "net"], "at DESC, id", skip));
    },
  },
  refunds: {
    title: "Refunds", any: READERS, columns: [col("at", "Refunded"), col("number", "Order"), money("amount", "Money returned"), money("net", "Of this, sales"), col("reason", "Reason")], note: "The sales part leaves out the tax inside the refund.",
    load: async ({ restaurantId, profile }, range, _, skip) => paged(Prisma.sql`
      SELECT e."orderId" || to_char(e.at, 'YYYYMMDDHH24MISSUS') AS id, ${at(Prisma.sql`e.at`, profile.timezone)} AS at, o."orderNumber" AS number, ROUND(e.refund * o."totalAmount" / NULLIF(o."totalAmount" - o."taxAmount", 0), 2)::float8 AS amount, e.refund::float8 AS net,
        COALESCE((SELECT f.reason FROM "PaymentRefund" f WHERE f."orderId" = e."orderId" AND f."createdAt" = e.at LIMIT 1), '') AS reason
      FROM (${await salesEvents(restaurantId, range)}) e JOIN "Order" o ON o.id = e."orderId" WHERE e.kind = 'REFUND'`, ["amount", "net"], "at DESC, id", skip),
  },
  cancelled: {
    title: "Cancelled orders", any: READERS, columns: [col("at", "Placed"), col("number", "Order"), col("channel", "Order type"), money("total", "Bill")],
    load: async ({ restaurantId, profile }, range, _, skip) => channelNames(await paged(Prisma.sql`
      SELECT o.id, ${at(Prisma.sql`o."createdAt"`, profile.timezone)} AS at, o."orderNumber" AS number, o."orderType"::text AS channel, o."totalAmount"::float8 AS total FROM "Order" o
      WHERE o."restaurantId" = ${restaurantId} AND o.status = 'CANCELLED' AND ${IS_ORDER} AND o."createdAt" >= ${range.start} AND o."createdAt" < ${range.end}`, ["total"], "at DESC, id", skip)),
  },
  payments: {
    title: "Payments", any: READERS, columns: [col("at", "Paid"), col("number", "Order"), col("method", "Method"), money("amount", "Bill"), money("tip", "Tip")],
    load: ({ restaurantId, profile }, range, query, skip) => { const method = query.get("method"); return paged(Prisma.sql`
      SELECT p.id, ${at(Prisma.sql`p."createdAt"`, profile.timezone)} AS at, o."orderNumber" AS number, INITCAP(REPLACE(p.method::text, '_', ' ')) AS method, p.amount::float8 AS amount, p."tipAmount"::float8 AS tip FROM "Payment" p JOIN "Order" o ON o.id = p."orderId"
      WHERE p."restaurantId" = ${restaurantId} AND p.status IN ('SUCCEEDED', 'REFUNDED') AND p."createdAt" >= ${range.start} AND p."createdAt" < ${range.end} ${and([method && METHODS.includes(method) && Prisma.sql`p.method::text = ${method}`])}`, ["amount", "tip"], "at DESC, id", skip); },
  },
  expenses: {
    title: "Expenses", any: ["finance.view", "finance.reports"], note: "Approved expenses. Waste and rider pay are booked by the app and are not in this list.", columns: [col("at", "Date"), col("title", "Expense"), col("account", "Account"), col("payee", "Paid to"), money("amount", "Amount")],
    load: async ({ restaurantId, profile, actor }, range, query, skip) => {
      const category = query.get("category");
      const wages = Prisma.sql`x."categoryCode" IN (${ACCOUNT.salaries}, ${ACCOUNT.bonuses})`;
      const open = can(actor, "finance.reports");
      const page = await paged(Prisma.sql`
        SELECT CASE WHEN ${!open} AND ${wages} THEN 'wages' ELSE x.id END AS id, to_char(${zoned(Prisma.sql`x.date`, profile.timezone)}, 'YYYY-MM-DD') AS at, CASE WHEN ${!open} AND ${wages} THEN 'Other running costs' ELSE x.title END AS title, CASE WHEN ${!open} AND ${wages} THEN 'other' ELSE x."categoryCode" END AS account,
          CASE WHEN ${!open} AND ${wages} THEN '' ELSE COALESCE(x.payee, '') END AS payee, x.amount::float8 AS amount
        FROM "Expense" x WHERE x."restaurantId" = ${restaurantId} AND x.status = 'APPROVED' AND x.date >= ${range.start} AND x.date < ${range.end} ${and([category && (category === "other" ? wages : Prisma.sql`x."categoryCode" = ${category} ${open ? Prisma.empty : Prisma.sql`AND NOT ${wages}`}`)])}`, ["amount"], "at DESC, id", skip);
      return { ...page, rows: page.rows.map((r) => ({ ...r, account: CHART_OF_ACCOUNTS.find((a) => a.code === r.account)?.name ?? (r.account === "other" ? "Other running costs" : r.account) })) };
    },
  },
  wastage: stockList("Food wastage", "WASTAGE"), corrections: stockList("Stock corrections", "CORRECTION", "A positive value means less was found than recorded."),
  free: {
    title: "Free dishes", any: READERS, columns: [col("at", "Ordered"), col("number", "Order"), col("name", "Dish"), count("quantity", "Portions"), col("why", "Kind")],
    load: ({ restaurantId, profile }, range, _, skip) => paged(Prisma.sql`
      SELECT i.id, ${at(Prisma.sql`o."createdAt"`, profile.timezone)} AS at, o."orderNumber" AS number, i."nameSnapshot" AS name, i.quantity, CASE WHEN o."orderNumber" LIKE 'FREE-%' THEN 'After a complaint' ELSE 'Free on the bill' END AS why FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
      WHERE o."restaurantId" = ${restaurantId} AND o.status <> 'CANCELLED' AND (i."unitPrice" = 0 OR o."orderNumber" LIKE 'FREE-%') AND o."createdAt" >= ${range.start} AND o."createdAt" < ${range.end}`, ["quantity"], "at DESC, id", skip),
  },
  late: {
    title: "Late orders", any: ["reports.view"], columns: [col("at", "Ready"), col("number", "Order"), col("minutes", "Took", "MINUTES"), col("planned", "Planned", "MINUTES")],
    load: ({ restaurantId, profile }, range, _, skip) => paged(Prisma.sql`
      SELECT * FROM (SELECT o.id, ${at(Prisma.sql`o."readyAt"`, profile.timezone)} AS at, o."orderNumber" AS number, ROUND((EXTRACT(EPOCH FROM o."readyAt" - o."approvedAt") / 60)::numeric, 1)::float8 AS minutes, (SELECT MAX(m."prepTimeMinutes") FROM "OrderItem" i JOIN "MenuItem" m ON m.id = i."menuItemId" WHERE i."orderId" = o.id)::int AS planned FROM "Order" o
        WHERE o."restaurantId" = ${restaurantId} AND o.status <> 'CANCELLED' AND o."readyAt" >= ${range.start} AND o."readyAt" < ${range.end} AND o."readyAt" > o."approvedAt") x WHERE minutes > planned`, [], "minutes DESC, id", skip),
  },
  points: {
    title: "Points corrections", any: ["reports.view", "campaigns.manage"], columns: [col("at", "Time"), count("points", "Points"), col("reason", "Reason"), col("by", "By")],
    load: async ({ restaurantId, profile }, range, _, skip) => ((await loyaltyReady()) ? paged(Prisma.sql`
      SELECT e.id, ${at(Prisma.sql`e."createdAt"`, profile.timezone)} AS at, t."pointsDelta" AS points, t.reason, e."actorName" AS by FROM "LoyaltyEntry" e JOIN "LoyaltyTransaction" t ON t.id = e."transactionId"
      WHERE e."restaurantId" = ${restaurantId} AND e.type = 'ADJUSTMENT' AND e."createdAt" >= ${range.start} AND e."createdAt" < ${range.end}`, ["points"], "at DESC, id", skip) : { rows: [], count: 0 }),
  },
};

/** The records behind a figure, fifty at a time. */
export async function records(actor: Actor, query: URLSearchParams) {
  const name = query.get("list") ?? "";
  const list = Object.hasOwn(LISTS, name) ? LISTS[name] : null;
  if (!list) throw new NotFoundError();
  if (!can(actor, ...list.any)) throw new ForbiddenError();
  const scope = await scopeOf(actor, query);
  const skip = Math.min(1_000_000, Math.max(0, Math.trunc(Number(query.get("skip") ?? 0)) || 0));
  const page = await list.load(scope, rangeOf(scope, query), query, skip);
  return { title: list.title, note: list.note ?? null, columns: list.columns, currency: scope.profile.currency, skip, size: PAGE, ...page };
}
export type Records = Awaited<ReturnType<typeof records>>;

export const recordsResource: Resource = { any: [...new Set(Object.values(LISTS).flatMap((l) => l.any))], read: records };
