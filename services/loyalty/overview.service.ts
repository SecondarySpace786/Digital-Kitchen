import "server-only";
import { z } from "zod";
import { FREE_ITEM_TYPES, type BenefitConfig, type BenefitType } from "@/lib/loyalty/benefits";
import { ISSUING_TYPES } from "@/lib/loyalty/program";
import { addDays, PERIODS, resolvePeriod, type Period } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { ensureOpen, readProgram, type Tx } from "./ledger.service";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const overviewQuery = z.object({ period: z.enum(PERIODS).default("this_month"), from: day.optional(), to: day.optional() })
  .refine((q) => !q.from || !q.to || q.from <= q.to, "The start date must be before the end date.");

const GIVEN = [...ISSUING_TYPES, "ADJUSTMENT"];

async function periodNumbers(db: Tx, restaurantId: string, { start, end }: Period["previous"]) {
  const during = { gte: start, lt: end };
  const [[points], [people], newMembers, rewards, referrals] = await Promise.all([
    db.$queryRaw<{ issued: number; redeemed: number; expired: number }[]>`
      SELECT COALESCE(SUM(t."pointsDelta") FILTER (WHERE e.type = ANY(${GIVEN}) AND t."pointsDelta" > 0), 0)::int AS issued,
        COALESCE(-SUM(t."pointsDelta") FILTER (WHERE e.type IN ('REDEEMED', 'REFUNDED')), 0)::int AS redeemed,
        COALESCE(-SUM(t."pointsDelta") FILTER (WHERE e.type = 'EXPIRED'), 0)::int AS expired
      FROM "LoyaltyEntry" e JOIN "LoyaltyTransaction" t ON t.id = e."transactionId"
      WHERE e."restaurantId" = ${restaurantId} AND e."createdAt" >= ${start} AND e."createdAt" < ${end}`,
    db.$queryRaw<{ active: number; customers: number; returning: number }[]>`
      SELECT COUNT(m.id)::int AS active, COUNT(*)::int AS customers,
        COUNT(*) FILTER (WHERE (SELECT COUNT(*) FROM "LoyaltyPurchase" x WHERE x."customerId" = p."customerId" AND x.counts AND x."completedAt" < ${end}) > 1)::int AS returning
      FROM (SELECT DISTINCT "customerId" FROM "LoyaltyPurchase" WHERE "restaurantId" = ${restaurantId} AND counts AND "completedAt" >= ${start} AND "completedAt" < ${end}) p
      LEFT JOIN "Membership" m ON m."customerId" = p."customerId" AND m.status = 'ACTIVE'`,
    db.membership.count({ where: { restaurantId, joinedAt: during } }),
    db.voucher.count({ where: { restaurantId, status: "USED", usedAt: during } }),
    db.referral.count({ where: { restaurantId, status: "QUALIFIED", qualifiedAt: during } }),
  ]);
  return {
    newMembers, activeMembers: people.active, returning: people.returning, repeatRate: people.customers ? Math.round((people.returning / people.customers) * 1000) / 10 : 0,
    issued: points.issued, redeemed: points.redeemed, expired: points.expired, rewardsRedeemed: rewards, referrals,
  };
}

/** What one point is worth: the set value, or the average of what the Reward Store gives for it. */
export async function valueOfPoint(db: Tx, restaurantId: string, pointValue: number) {
  if (pointValue > 0) return pointValue;
  const [rewards, average] = await Promise.all([
    db.loyaltyReward.findMany({ where: { restaurantId, isActive: true, points: { gt: 0 } } }), db.loyaltyPurchase.aggregate({ where: { restaurantId, counts: true }, _avg: { amount: true } }),
  ]);
  const ids = rewards.map((r) => (r.config as BenefitConfig).menuItemId).filter((x): x is string => !!x);
  const dishes = await db.menuItem.findMany({ where: { restaurantId, id: { in: ids } }, select: { id: true, basePrice: true } });
  const order = Number(average._avg.amount ?? 0);
  const values = rewards.flatMap((reward) => {
    const config = reward.config as BenefitConfig;
    const type = reward.type as BenefitType;
    const worth = type === "FIXED" ? (config.amount ?? 0)
      : type === "PERCENT" ? Math.min((order * (config.percent ?? 0)) / 100, config.maxDiscount ?? Infinity)
      : FREE_ITEM_TYPES.includes(type) ? Number(dishes.find((d) => d.id === config.menuItemId)?.basePrice ?? 0) * (config.quantity ?? 1) : 0;
    return worth > 0 ? [worth / reward.points] : [];
  });
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

/** The twelve calendar months that end with this day, as YYYY-MM. */
function lastMonths(day: string) {
  const [year, month] = day.split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(year, month - 12 + i, 1)).toISOString().slice(0, 7));
}

export async function getOverview(restaurantId: string, q: z.infer<typeof overviewQuery>, now = new Date()) {
  await ensureOpen(restaurantId);
  const { timezone, currency } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true, currency: true } });
  const period = resolvePeriod(q.period, timezone, q, now);
  const days = Math.round((period.end.getTime() - period.start.getTime()) / 86_400_000);
  const format = days > 62 ? "YYYY-MM" : "YYYY-MM-DD";
  const { start, end } = period;
  const settings = await readProgram(prisma, restaurantId);

  const [current, previous, totalMembers, balance, [held], activeCoupons, pointValue, flow, growth, redemptions, visits, levels, topRewards, upgrades, campaigns] = await Promise.all([
    periodNumbers(prisma, restaurantId, period), periodNumbers(prisma, restaurantId, period.previous),
    prisma.membership.count({ where: { restaurantId } }), prisma.customer.aggregate({ where: { restaurantId }, _sum: { loyaltyPoints: true } }),
    prisma.$queryRaw<{ points: number }[]>`
      SELECT COALESCE(-SUM(t."pointsDelta"), 0)::int AS points FROM "LoyaltyEntry" e JOIN "LoyaltyTransaction" t ON t.id = e."transactionId"
      WHERE e."restaurantId" = ${restaurantId} AND e.type = 'RESERVED'
        AND NOT EXISTS (SELECT 1 FROM "LoyaltyEntry" x WHERE x."restaurantId" = e."restaurantId" AND x.key IN ('use:' || substr(e.key, 6), 'return:' || substr(e.key, 6)))`,
    prisma.loyaltyOffer.count({ where: { restaurantId, kind: "COUPON", isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] } }),
    valueOfPoint(prisma, restaurantId, settings.redeem.pointValue),
    prisma.$queryRaw<{ at: string; issued: number; redeemed: number }[]>`
      SELECT to_char(e."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timezone}, ${format}) AS at,
        COALESCE(SUM(t."pointsDelta") FILTER (WHERE e.type = ANY(${GIVEN}) AND t."pointsDelta" > 0), 0)::int AS issued, COALESCE(-SUM(t."pointsDelta") FILTER (WHERE e.type IN ('REDEEMED', 'REFUNDED')), 0)::int AS redeemed
      FROM "LoyaltyEntry" e JOIN "LoyaltyTransaction" t ON t.id = e."transactionId" WHERE e."restaurantId" = ${restaurantId} AND e."createdAt" >= ${start} AND e."createdAt" < ${end} GROUP BY 1`,
    prisma.$queryRaw<{ at: string; members: number }[]>`
      SELECT to_char("joinedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timezone}, 'YYYY-MM') AS at, COUNT(*)::int AS members FROM "Membership" WHERE "restaurantId" = ${restaurantId} AND "joinedAt" >= ${new Date(end.getTime() - 366 * 86_400_000)} AND "joinedAt" < ${end} GROUP BY 1`,
    prisma.$queryRaw<{ at: string; rewards: number }[]>`
      SELECT to_char("usedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timezone}, ${format}) AS at, COUNT(*)::int AS rewards FROM "Voucher" WHERE "restaurantId" = ${restaurantId} AND status = 'USED' AND "usedAt" >= ${start} AND "usedAt" < ${end} GROUP BY 1`,
    prisma.$queryRaw<{ at: string; first: number; returning: number }[]>`
      SELECT at, COUNT(*) FILTER (WHERE nth = 1)::int AS first, COUNT(*) FILTER (WHERE nth > 1)::int AS returning FROM (
        SELECT to_char("completedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timezone}, ${format}) AS at, "completedAt", ROW_NUMBER() OVER (PARTITION BY "customerId" ORDER BY "completedAt", id) AS nth
        FROM "LoyaltyPurchase" WHERE "restaurantId" = ${restaurantId} AND counts AND "completedAt" < ${end}
      ) o WHERE "completedAt" >= ${start} GROUP BY 1`,
    prisma.$queryRaw<{ name: string; color: string; members: number }[]>`
      SELECT COALESCE(l.name, 'No level') AS name, COALESCE(l.color, '#a1a1aa') AS color, COUNT(*)::int AS members FROM "Membership" m LEFT JOIN "MembershipLevel" l ON l.id = m."levelId" WHERE m."restaurantId" = ${restaurantId} GROUP BY l.name, l.color, l.rank ORDER BY l.rank NULLS FIRST`,
    prisma.$queryRaw<{ name: string; used: number }[]>`
      SELECT name, COUNT(*)::int AS used FROM "Voucher" WHERE "restaurantId" = ${restaurantId} AND status = 'USED' AND "usedAt" >= ${start} AND "usedAt" < ${end} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8`,
    prisma.$queryRaw<{ name: string; upgrades: number }[]>`
      SELECT "toLevel" AS name, COUNT(*)::int AS upgrades FROM "MembershipEvent" WHERE "restaurantId" = ${restaurantId} AND kind = 'UPGRADED' AND "fromLevel" IS NOT NULL AND "toLevel" IS NOT NULL AND "createdAt" >= ${start} AND "createdAt" < ${end} GROUP BY 1 ORDER BY 2 DESC`,
    prisma.$queryRaw<{ name: string; sent: number; orders: number }[]>`
      SELECT c.name, (SELECT COUNT(*) FROM "MarketingMessage" m WHERE m."campaignId" = c.id AND m.status = 'SENT')::int AS sent,
        (SELECT COUNT(DISTINCT b."orderId") FROM "OrderBenefit" b JOIN "MarketingMessage" m ON m."campaignId" = c.id AND m."customerId" = b."customerId" AND m.status = 'SENT' WHERE b."refId" = c."offerId" AND b.kind = 'COUPON' AND b.status = 'USED' AND b."createdAt" >= c."startedAt")::int AS orders
      FROM "Campaign" c WHERE c."restaurantId" = ${restaurantId} AND c."startedAt" >= ${start} AND c."startedAt" < ${end} ORDER BY c."startedAt" DESC LIMIT 8`,
  ]);

  const buckets: string[] = [];
  for (let d = period.from; d <= period.to; d = addDays(d, 1)) {
    const key = d.slice(0, format.length);
    if (buckets.at(-1) !== key) buckets.push(key);
  }
  const available = balance._sum.loyaltyPoints ?? 0;
  const pending = held.points;
  return {
    currency, timezone, period: { key: period.key, from: period.from, to: period.to }, enabled: settings.enabled, current, previous,
    now: { totalMembers, available, pending, activeCoupons, outstandingValue: Math.round((available + pending) * pointValue), pointValue: Math.round(pointValue * 100) / 100, valueIsSet: settings.redeem.pointValue > 0 },
    charts: {
      points: buckets.map((at) => ({ at, issued: 0, redeemed: 0, ...flow.find((f) => f.at === at) })),
      redemptions: buckets.map((at) => ({ at, rewards: redemptions.find((r) => r.at === at)?.rewards ?? 0 })),
      visits: buckets.map((at) => ({ at, first: 0, returning: 0, ...visits.find((v) => v.at === at) })),
      growth: lastMonths(period.to).map((at) => ({ at, members: growth.find((g) => g.at === at)?.members ?? 0 })), levels, topRewards, upgrades, campaigns,
    },
  };
}
export type LoyaltyOverview = Awaited<ReturnType<typeof getOverview>>;
