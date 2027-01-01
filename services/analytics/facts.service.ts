import "server-only";
import { Prisma } from "@prisma/client";
import type { Channel, Source } from "@/lib/analytics/channels";
import { ACCOUNT } from "@/lib/finance/accounts";
import { stockAccount, POSTABLE_MOVEMENTS } from "@/lib/finance/posting";
import { prisma } from "@/lib/prisma";
import { cxReady } from "@/services/cx/ready";
import { deliveryReady } from "@/services/delivery/ready";

export interface Range { start: Date; end: Date }

/** A sale counts from the moment it is served, the same rule the books use. */
export const SOLD_AT = Prisma.sql`COALESCE(o."servedAt", o."completedAt", o."updatedAt")`;
export const IS_SOLD = Prisma.sql`o.status IN ('SERVED', 'COMPLETED')`;
/** Free replacement dishes settle a complaint. They cost food but are not a customer's order. */
export const IS_FREE = Prisma.sql`(starts_with(o.id, 'free_') OR o."orderNumber" LIKE 'FREE-%')`;
export const IS_ORDER = Prisma.sql`NOT ${IS_FREE}`;
/** Older orders carry their origin in the number, newer ones in the id. */
export const SOURCE = Prisma.sql`CASE WHEN starts_with(o.id, 'pos_') OR o."orderNumber" LIKE 'POS-%' THEN 'POS' WHEN o."orderType" = 'DELIVERY' THEN 'DELIVERY' WHEN o."guestKey" IS NOT NULL THEN 'QR' ELSE 'STAFF' END`;

export const zoned = (at: Prisma.Sql, timeZone: string) => Prisma.sql`((${at} AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})`;

/**
 * Every event that changes sales, one row each: a sale, a refund, or a discount given after the sale was booked.
 * Refunds count on the day the money went back, without the tax in them.
 */
export async function salesEvents(restaurantId: string, { start, end }: Range) {
  const cx = await cxReady();
  const adjusted = Prisma.sql`r.status = 'COMPLETED' AND jsonb_typeof(r.adjustment) = 'object'`;
  const part = (key: string) => Prisma.sql`COALESCE((r.adjustment->>${key})::numeric, 0)`;
  const zero = Prisma.sql`0::numeric`;
  const refund = (amount: Prisma.Sql) => Prisma.sql`${amount} - ROUND(${amount} * o."taxAmount" / NULLIF(o."totalAmount", 0), 2)`;
  const late = cx
    ? Prisma.sql`LEFT JOIN (SELECT r."orderId", SUM(${part("discount")}) AS discount, SUM(${part("tax")}) AS tax, SUM(${part("service")}) AS service FROM "ServiceRecovery" r WHERE r."restaurantId" = ${restaurantId} AND ${adjusted} GROUP BY 1) a ON a."orderId" = o.id`
    : Prisma.sql`CROSS JOIN (SELECT ${zero} AS discount, ${zero} AS tax, ${zero} AS service) a`;
  const own = Prisma.sql`o."restaurantId" = ${restaurantId} AND ${IS_SOLD}`;
  return Prisma.sql`
    SELECT o.id AS "orderId", 'SALE' AS kind, ${SOLD_AT} AS at, o."orderType"::text AS channel, ${SOURCE} AS source, CASE WHEN ${IS_ORDER} THEN 1 ELSE 0 END AS orders,
      o."totalAmount" + o."discountAmount" - o."taxAmount" + COALESCE(a.service, 0) AS gross, o."discountAmount" - COALESCE(a.discount, 0) AS discount, ${zero} AS refund,
      o."taxAmount" + COALESCE(a.tax, 0) AS tax, o."serviceCharge" + COALESCE(a.service, 0) AS service, o."deliveryFee" AS delivery
    FROM "Order" o ${late}
    WHERE ${own} AND ${SOLD_AT} >= ${start} AND ${SOLD_AT} < ${end}
    UNION ALL
    SELECT o.id, 'REFUND', p."updatedAt", o."orderType"::text, ${SOURCE}, 0, ${zero}, ${zero}, ${refund(Prisma.sql`p.amount`)}, ${zero}, ${zero}, ${zero}
    FROM "Payment" p JOIN "Order" o ON o.id = p."orderId"
    WHERE ${own} AND p.status = 'REFUNDED' AND p."updatedAt" >= ${start} AND p."updatedAt" < ${end} AND p."updatedAt" >= ${SOLD_AT}
    ${cx ? Prisma.sql`UNION ALL
    SELECT o.id, 'REFUND', f."createdAt", o."orderType"::text, ${SOURCE}, 0, ${zero}, ${zero}, ${refund(Prisma.sql`f.amount`)}, ${zero}, ${zero}, ${zero}
    FROM "PaymentRefund" f JOIN "Order" o ON o.id = f."orderId"
    WHERE ${own} AND f."createdAt" >= ${start} AND f."createdAt" < ${end} AND f."createdAt" >= ${SOLD_AT}
    UNION ALL
    SELECT o.id, 'LATE_DISCOUNT', r."completedAt", o."orderType"::text, ${SOURCE}, 0, -${part("service")}, ${part("discount")}, ${zero}, -${part("tax")}, -${part("service")}, ${zero}
    FROM "ServiceRecovery" r JOIN "Order" o ON o.id = r."orderId"
    WHERE ${own} AND ${adjusted} AND r."completedAt" >= ${start} AND r."completedAt" < ${end}` : Prisma.empty}`;
}

export interface SalesRow {
  day: string; hour: number; channel: Channel; source: Source; orders: number;
  gross: number; discount: number; refund: number; net: number; tax: number; service: number; delivery: number;
}

const NUMBERS = ["gross", "discount", "refund", "tax", "service", "delivery"] as const;

/** Sales per local day, hour, channel and source. Every sales chart is a sum of these rows, so they always agree. */
export async function salesRows(restaurantId: string, range: Range, timeZone: string): Promise<SalesRow[]> {
  const rows = await prisma.$queryRaw<(Omit<SalesRow, (typeof NUMBERS)[number] | "net"> & Record<(typeof NUMBERS)[number], number>)[]>`
    WITH e AS (${await salesEvents(restaurantId, range)})
    SELECT to_char(${zoned(Prisma.sql`e.at`, timeZone)}, 'YYYY-MM-DD') AS day, EXTRACT(HOUR FROM ${zoned(Prisma.sql`e.at`, timeZone)})::int AS hour, channel, source, SUM(orders)::int AS orders,
      ${Prisma.join(NUMBERS.map((n) => Prisma.sql`SUM(${Prisma.raw(n)})::float8 AS ${Prisma.raw(n)}`))}
    FROM e GROUP BY 1, 2, 3, 4 ORDER BY 1, 2`;
  return rows.map((r) => ({ ...r, net: r.gross - r.discount - r.refund }));
}

export interface BookRow { day: string; code: string; debit: number; credit: number }

/** The same postings the books would make, summed per day and account, for a restaurant that has not opened its books. */
export async function unbookedRows(restaurantId: string, { start, end }: Range, timeZone: string): Promise<BookRow[]> {
  const events = await salesEvents(restaurantId, { start, end });
  const day = (at: Prisma.Sql) => Prisma.sql`to_char(${zoned(at, timeZone)}, 'YYYY-MM-DD')`;
  const [sales, stock, expenses, riders] = await Promise.all([
    prisma.$queryRaw<{ day: string; gross: number; discount: number; refund: number; service: number; delivery: number }[]>`
      WITH e AS (${events}) SELECT ${day(Prisma.sql`e.at`)} AS day, SUM(gross)::float8 AS gross, SUM(discount)::float8 AS discount, SUM(refund)::float8 AS refund, SUM(service)::float8 AS service, SUM(delivery)::float8 AS delivery FROM e GROUP BY 1`,
    prisma.$queryRaw<{ day: string; type: string; cost: number }[]>`
      SELECT ${day(Prisma.sql`s."createdAt"`)} AS day, s.type::text AS type, -SUM(SIGN(s.quantity) * s.cost)::float8 AS cost FROM "StockMovement" s
      WHERE s."restaurantId" = ${restaurantId} AND s.type::text IN (${Prisma.join(POSTABLE_MOVEMENTS)}) AND s."createdAt" >= ${start} AND s."createdAt" < ${end} GROUP BY 1, 2`,
    prisma.$queryRaw<{ day: string; code: string; amount: number }[]>`
      SELECT ${day(Prisma.sql`x.date`)} AS day, x."categoryCode" AS code, SUM(x.amount)::float8 AS amount FROM "Expense" x
      WHERE x."restaurantId" = ${restaurantId} AND x.status = 'APPROVED' AND x.date >= ${start} AND x.date < ${end} GROUP BY 1, 2`,
    (await deliveryReady())
      ? prisma.$queryRaw<{ day: string; kind: string; amount: number }[]>`
          SELECT ${day(Prisma.sql`r."createdAt"`)} AS day, r.kind, SUM(r.amount)::float8 AS amount FROM "RiderEarning" r
          WHERE r."restaurantId" = ${restaurantId} AND r.status IN ('PENDING', 'SETTLED') AND r.kind <> 'TIP' AND r."createdAt" >= ${start} AND r."createdAt" < ${end} GROUP BY 1, 2`
      : [],
  ]);
  const debit = (d: string, code: string, amount: number): BookRow => ({ day: d, code, debit: Math.max(0, amount), credit: Math.max(0, -amount) });
  return [
    ...sales.flatMap((s) => [debit(s.day, ACCOUNT.foodSales, -(s.gross - s.service - s.delivery)), debit(s.day, ACCOUNT.serviceIncome, -s.service), debit(s.day, ACCOUNT.deliveryIncome, -s.delivery),
      debit(s.day, ACCOUNT.discounts, s.discount), debit(s.day, ACCOUNT.salesReturns, s.refund)]),
    ...stock.map((s) => debit(s.day, stockAccount(s.type), s.cost)),
    ...expenses.map((x) => debit(x.day, x.code, x.amount)),
    ...riders.map((r) => debit(r.day, r.kind === "BONUS" ? ACCOUNT.bonuses : ACCOUNT.deliveryCosts, r.kind === "DEDUCTION" ? -r.amount : r.amount)),
  ].filter((r) => r.debit || r.credit);
}
