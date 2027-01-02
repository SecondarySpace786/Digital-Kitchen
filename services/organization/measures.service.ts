import "server-only";
import { EMPTY_PARTS, type Parts } from "@/lib/organization/measures";
import { prisma } from "@/lib/prisma";
import { IS_ORDER, IS_SOLD, SOLD_AT } from "@/services/analytics/facts.service";
import { cxReady } from "@/services/cx/ready";
import { deliveryReady } from "@/services/delivery/ready";
import type { OrgBranch } from "./context";
import { clocksOf, profitFigures, salesFigures, type Asked, type BranchClock, type ProfitFigures } from "./figures.service";

type Row = { id: string } & Partial<Record<keyof Parts, number | null>>;

/** Counts of work done, one row per branch and query. */
async function workOf({ ids, window }: BranchClock, which: "current" | "previous"): Promise<Row[]> {
  const { start, end } = which === "current" ? window : window.previous;
  const [cx, deliveries] = await Promise.all([cxReady(), deliveryReady()]);
  return (await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT o."restaurantId" AS id, COUNT(*)::int AS placed, COUNT(*) FILTER (WHERE o.status = 'CANCELLED')::int AS cancelled FROM "Order" o
      WHERE o."restaurantId" = ANY(${ids}::text[]) AND o."createdAt" >= ${start} AND o."createdAt" < ${end} AND ${IS_ORDER} GROUP BY 1`,
    prisma.$queryRaw<Row[]>`
      SELECT o."restaurantId" AS id, COUNT(*) FILTER (WHERE o."readyAt" > o."approvedAt")::int AS prepared,
        SUM(EXTRACT(EPOCH FROM o."readyAt" - o."approvedAt") / 60) FILTER (WHERE o."readyAt" > o."approvedAt")::float8 AS "prepMinutes"
      FROM "Order" o WHERE o."restaurantId" = ANY(${ids}::text[]) AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} >= ${start} AND ${SOLD_AT} < ${end} GROUP BY 1`,
    prisma.$queryRaw<Row[]>`
      SELECT id, COUNT(*)::int AS customers, COUNT(*) FILTER (WHERE before > 0 OR now > 1)::int AS returning FROM (
        SELECT o."restaurantId" AS id, o."customerId", COUNT(*) FILTER (WHERE ${SOLD_AT} < ${start}) AS before, COUNT(*) FILTER (WHERE ${SOLD_AT} >= ${start}) AS now
        FROM "Order" o WHERE o."restaurantId" = ANY(${ids}::text[]) AND o."customerId" IS NOT NULL AND ${IS_SOLD} AND ${IS_ORDER} AND ${SOLD_AT} < ${end} GROUP BY 1, 2
      ) c WHERE now > 0 GROUP BY 1`,
    prisma.$queryRaw<Row[]>`SELECT "restaurantId" AS id, COUNT(*)::int AS reviews, SUM(rating)::int AS stars FROM "Review" WHERE "restaurantId" = ANY(${ids}::text[]) AND "createdAt" >= ${start} AND "createdAt" < ${end} GROUP BY 1`,
    prisma.$queryRaw<Row[]>`
      SELECT "restaurantId" AS id, -SUM(SIGN(quantity) * cost) FILTER (WHERE type = 'WASTAGE')::float8 AS wastage, -SUM(SIGN(quantity) * cost) FILTER (WHERE type = 'CONSUMPTION')::float8 AS consumption
      FROM "StockMovement" WHERE "restaurantId" = ANY(${ids}::text[]) AND type IN ('WASTAGE', 'CONSUMPTION') AND "createdAt" >= ${start} AND "createdAt" < ${end} GROUP BY 1`,
    // A shift still running counts until now, and only the part inside the period counts.
    prisma.$queryRaw<Row[]>`
      SELECT "restaurantId" AS id, COUNT(*)::int AS shifts, SUM(GREATEST(0, EXTRACT(EPOCH FROM LEAST(COALESCE("clockOutAt", ${new Date()}), ${end}) - GREATEST("clockInAt", ${start})) / 60))::float8 AS "workedMinutes"
      FROM "StaffShift" WHERE "restaurantId" = ANY(${ids}::text[]) AND "clockInAt" < ${end} AND COALESCE("clockOutAt", ${new Date()}) > ${start} GROUP BY 1`,
    prisma.$queryRaw<Row[]>`
      SELECT e."restaurantId" AS id, SUM(t."pointsDelta") FILTER (WHERE e.type = 'EARNED')::int AS "pointsEarned", -SUM(t."pointsDelta") FILTER (WHERE e.type = 'REDEEMED')::int AS "pointsRedeemed"
      FROM "LoyaltyEntry" e JOIN "LoyaltyTransaction" t ON t.id = e."transactionId" WHERE e."restaurantId" = ANY(${ids}::text[]) AND e."createdAt" >= ${start} AND e."createdAt" < ${end} GROUP BY 1`,
    cx ? prisma.$queryRaw<Row[]>`SELECT "restaurantId" AS id, COUNT(*)::int AS complaints FROM "Complaint" WHERE "restaurantId" = ANY(${ids}::text[]) AND NOT "onHold" AND "createdAt" >= ${start} AND "createdAt" < ${end} GROUP BY 1` : [],
    deliveries ? prisma.$queryRaw<Row[]>`
      SELECT "restaurantId" AS id, COUNT(*)::int AS delivered, SUM(EXTRACT(EPOCH FROM "deliveredAt" - GREATEST("createdAt", COALESCE("releaseAt", "createdAt"))) / 60)::float8 AS "deliveryMinutes",
        COUNT("promisedTo")::int AS promised, COUNT(*) FILTER (WHERE "deliveredAt" <= "promisedTo")::int AS "onTime"
      FROM "DeliveryJob" WHERE "restaurantId" = ANY(${ids}::text[]) AND leg = 'DELIVERED' AND "deliveredAt" >= ${start} AND "deliveredAt" < ${end} GROUP BY 1` : [],
  ])).flat();
}

export interface BranchParts { branch: OrgBranch; parts: Parts }

/** All comparable figures of several branches, with a fixed number of queries however many branches there are. */
export async function branchParts(branches: OrgBranch[], asked: Asked, which: "current" | "previous" = "current", seesProfit = true) {
  const [sales, profit, work] = await Promise.all([
    salesFigures(branches, asked, which),
    seesProfit ? profitFigures(branches, asked, which) : null,
    Promise.all(clocksOf(branches, asked).map((clock) => workOf(clock, which))),
  ]);
  const byBranch = Map.groupBy(work.flat(), (r) => r.id);
  const rows = branches.map((branch): BranchParts => {
    const { averageOrder: _average, ...own } = sales.of(branch.id);
    void _average;
    const p = profit?.of(branch.id);
    const parts: Parts = { ...EMPTY_PARTS, ...own, ...(p && { cogs: p.cogs, expenses: p.operatingExpenses, labour: p.labour, operatingProfit: p.operatingProfit, netProfit: p.netProfit }) };
    for (const { id: _id, ...row } of byBranch.get(branch.id) ?? []) { void _id; for (const [key, value] of Object.entries(row)) if (value !== null) parts[key as keyof Parts] = Number(value); }
    return { branch, parts };
  });
  return { rows, sales, profit: profit as ProfitFigures | null };
}
