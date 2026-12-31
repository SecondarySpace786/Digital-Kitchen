import "server-only";
import { Prisma } from "@prisma/client";
import { percent } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { IS_ORDER, IS_SOLD, SOLD_AT, zoned, type Range } from "./facts.service";

export interface CustomerRow { id: string; name: string | null; phone: string | null; first: Date; last: Date; orders: number; spend: number; before: number; orderedBefore: number; now: number; spent: number; delivery: number; dineIn: number; takeaway: number }

/**
 * One row per known customer with at least one served order before the end of the period.
 * An order without a customer is an anonymous guest and is never counted as a person.
 */
export const customerRows = (restaurantId: string, range: Range, previous: Range = range) => prisma.$queryRaw<CustomerRow[]>`
  SELECT c.id, c.name, c.phone, MIN(${SOLD_AT}) AS first, MAX(${SOLD_AT}) AS last, COUNT(*)::int AS orders, SUM(o."totalAmount" - o."taxAmount")::float8 AS spend,
    COUNT(*) FILTER (WHERE ${SOLD_AT} < ${range.start})::int AS before, COUNT(*) FILTER (WHERE ${SOLD_AT} >= ${previous.start} AND ${SOLD_AT} < ${previous.end})::int AS "orderedBefore",
    COUNT(*) FILTER (WHERE ${SOLD_AT} >= ${range.start})::int AS now, COALESCE(SUM(o."totalAmount" - o."taxAmount") FILTER (WHERE ${SOLD_AT} >= ${range.start}), 0)::float8 AS spent,
    COUNT(*) FILTER (WHERE o."orderType" = 'DELIVERY')::int AS delivery, COUNT(*) FILTER (WHERE o."orderType" = 'DINE_IN')::int AS "dineIn", COUNT(*) FILTER (WHERE o."orderType" = 'TAKEAWAY')::int AS takeaway
  FROM "Order" o JOIN "Customer" c ON c.id = o."customerId"
  WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} < ${range.end} GROUP BY c.id, c.name, c.phone`;

export function summarizeCustomers(rows: readonly CustomerRow[]) {
  const seen = rows.filter((r) => r.now > 0);
  const returning = seen.filter((r) => r.before > 0 || r.now > 1).length;
  const earlier = rows.filter((r) => r.orderedBefore > 0);
  return {
    identified: seen.length, fresh: seen.filter((r) => r.before === 0).length, old: seen.filter((r) => r.before > 0).length, repeatRate: percent(returning, seen.length),
    /** Customers of the period before who ordered again in this one. */
    kept: earlier.filter((r) => r.now > 0).length, earlier: earlier.length, retention: percent(earlier.filter((r) => r.now > 0).length, earlier.length),
  };
}

/** Orders that belong to a known customer, out of all orders. */
export async function identityCoverage(restaurantId: string, range: Range) {
  const [row] = await prisma.$queryRaw<{ orders: number; known: number }[]>`
    SELECT COUNT(*)::int AS orders, COUNT(o."customerId")::int AS known FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} >= ${range.start} AND ${SOLD_AT} < ${range.end}`;
  return { ...row, anonymous: row.orders - row.known, share: percent(row.known, row.orders) };
}

/** Days between one visit and the next. Several orders on one day are one visit. */
export async function visitGaps(restaurantId: string, range: Range, timeZone: string) {
  const [row] = await prisma.$queryRaw<{ average: number | null; median: number | null; gaps: number }[]>`
    SELECT AVG(gap)::float8 AS average, (percentile_cont(0.5) WITHIN GROUP (ORDER BY gap))::float8 AS median, COUNT(gap)::int AS gaps FROM (
      SELECT day, day - LAG(day) OVER (PARTITION BY "customerId" ORDER BY day) AS gap FROM (
        SELECT DISTINCT o."customerId", ${zoned(SOLD_AT, timeZone)}::date AS day FROM "Order" o
        WHERE o."restaurantId" = ${restaurantId} AND o."customerId" IS NOT NULL AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} < ${range.end}) d
    ) g WHERE day >= ${zoned(Prisma.sql`${range.start}::timestamp`, timeZone)}::date`;
  return row;
}

/** Customers grouped by the month of their first order, and how many of them ordered in each later month. */
export async function cohorts(restaurantId: string, end: Date, timeZone: string, months = 12) {
  const rows = await prisma.$queryRaw<{ cohort: string; month: number; customers: number }[]>`
    WITH v AS (
      SELECT o."customerId" AS id, date_trunc('month', ${zoned(SOLD_AT, timeZone)}) AS month FROM "Order" o
      WHERE o."restaurantId" = ${restaurantId} AND o."customerId" IS NOT NULL AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} < ${end} GROUP BY 1, 2
    ), f AS (SELECT id, MIN(month) AS cohort FROM v GROUP BY 1)
    SELECT to_char(f.cohort, 'YYYY-MM') AS cohort, ((EXTRACT(YEAR FROM v.month) - EXTRACT(YEAR FROM f.cohort)) * 12 + EXTRACT(MONTH FROM v.month) - EXTRACT(MONTH FROM f.cohort))::int AS month, COUNT(*)::int AS customers
    FROM v JOIN f ON f.id = v.id GROUP BY 1, 2`;
  return [...Map.groupBy(rows, (r) => r.cohort)].sort(([a], [b]) => a.localeCompare(b)).slice(-months).map(([cohort, own]) => {
    const size = own.find((r) => r.month === 0)?.customers ?? 0;
    return { cohort, size, months: own.filter((r) => r.month > 0).map((r) => ({ month: r.month, customers: r.customers, share: percent(r.customers, size) })).sort((a, b) => a.month - b.month) };
  });
}

/** Average of the ratings guests left. */
export async function guestRating(restaurantId: string, range: Range) {
  const row = await prisma.review.aggregate({ where: { restaurantId, createdAt: { gte: range.start, lt: range.end } }, _avg: { rating: true }, _count: true });
  return { rating: row._avg.rating === null ? null : Math.round(row._avg.rating * 100) / 100, reviews: row._count };
}
