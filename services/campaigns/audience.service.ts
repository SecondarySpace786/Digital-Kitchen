import "server-only";
import { NotFoundError } from "@/lib/errors";
import { audienceSchema, permissionsFor, type Audience, type MessageChannel } from "@/lib/loyalty/campaigns";
import { nextLevel } from "@/lib/loyalty/levels";
import { daysUntil, segmentRulesSchema, selectCustomers, type CustomerFacts, type SegmentRules } from "@/lib/loyalty/segments";
import { prisma } from "@/lib/prisma";
import { getZonedParts } from "@/lib/timezone";
import { readProgram, type Tx } from "@/services/loyalty/ledger.service";
import { levelRule, periodStart } from "@/services/loyalty/membership.service";

type Row = Omit<CustomerFacts, "levelRank" | "topLevel" | "nextLevelPercent" | "daysToBirthday" | "suspended" | "average"> & {
  birthMonth: number | null; birthDay: number | null; status: string | null; periodSpend: number; periodOrders: number; periodPoints: number;
};

/** Order history, membership and permissions. Complaints, staff notes and allergies are never read here. */
export async function customerFacts(restaurantId: string, now = new Date(), only?: string[], db: Tx = prisma): Promise<CustomerFacts[]> {
  const [settings, levels, { timezone }] = await Promise.all([
    readProgram(db, restaurantId),
    db.membershipLevel.findMany({ where: { restaurantId, isActive: true } }),
    db.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } }),
  ]);
  const soon = new Date(now.getTime() + settings.messages.expiryNoticeDays * 86_400_000);
  const since = periodStart(settings, now);
  const rows = await db.$queryRaw<Row[]>`
    SELECT c.id, c.name, c.email, c.phone, c."loyaltyPoints" AS points, COALESCE(m."joinedAt", c."createdAt") AS "joinedAt",
      m."levelId", m.status, m."birthMonth", m."birthDay", p.language,
      COALESCE(o.orders, 0)::int AS orders, COALESCE(o.spend, 0)::float8 AS spend, o."firstOrderAt", o."lastOrderAt",
      COALESCE(o.delivery, 0)::int AS delivery, COALESCE(o."dineIn", 0)::int AS "dineIn", COALESCE(o.takeaway, 0)::int AS takeaway,
      COALESCE(o."periodSpend", 0)::float8 AS "periodSpend", COALESCE(o."periodOrders", 0)::int AS "periodOrders", COALESCE(o."periodPoints", 0)::int AS "periodPoints",
      COALESCE((SELECT SUM(e.remaining) FROM "LoyaltyEntry" e WHERE e."customerId" = c.id AND e.remaining > 0 AND e."expiresAt" <= ${soon}), 0)::int AS "expiringPoints",
      (SELECT COUNT(*) FROM "Voucher" v WHERE v."customerId" = c.id AND v.status = 'ACTIVE' AND (v."expiresAt" IS NULL OR v."expiresAt" > ${now}))::int AS vouchers,
      ARRAY(SELECT k.channel FROM "MarketingConsent" k WHERE k."customerId" = c.id AND k.granted) AS consents
    FROM "Customer" c
    LEFT JOIN "Membership" m ON m."customerId" = c.id
    LEFT JOIN "CustomerPreference" p ON p."customerId" = c.id
    LEFT JOIN (
      SELECT "customerId", COUNT(*) AS orders, SUM(amount) AS spend, MIN("completedAt") AS "firstOrderAt", MAX("completedAt") AS "lastOrderAt",
        COUNT(*) FILTER (WHERE channel = 'DELIVERY') AS delivery, COUNT(*) FILTER (WHERE channel = 'DINE_IN') AS "dineIn", COUNT(*) FILTER (WHERE channel = 'TAKEAWAY') AS takeaway,
        SUM(amount) FILTER (WHERE "completedAt" >= ${since}) AS "periodSpend", COUNT(*) FILTER (WHERE "completedAt" >= ${since}) AS "periodOrders", SUM(points) FILTER (WHERE "completedAt" >= ${since}) AS "periodPoints"
      FROM "LoyaltyPurchase" WHERE "restaurantId" = ${restaurantId} AND counts GROUP BY 1
    ) o ON o."customerId" = c.id
    WHERE c."restaurantId" = ${restaurantId} AND (${only === undefined} OR c.id = ANY(${only ?? []}))
    ORDER BY c.id`;
  const rules = levels.map(levelRule);
  const top = rules.length > 1 ? Math.max(...rules.map((l) => l.rank)) : Infinity;
  const today = getZonedParts(now, timezone);
  return rows.map(({ birthMonth, birthDay, status, periodSpend, periodOrders, periodPoints, ...row }) => {
    const rank = rules.find((l) => l.id === row.levelId)?.rank ?? 0;
    return {
      ...row, average: row.orders ? row.spend / row.orders : 0, levelRank: rank, topLevel: rank >= top, suspended: status === "SUSPENDED", daysToBirthday: daysUntil(birthMonth, birthDay, today),
      nextLevelPercent: status ? (nextLevel(rules, rank || -Infinity, { spend: periodSpend, orders: periodOrders, points: periodPoints }, settings.levels.match)?.percent ?? null) : null,
    };
  });
}

async function rulesOf(restaurantId: string, audience: Audience): Promise<SegmentRules> {
  if (audience.rules) return audience.rules;
  const segment = await prisma.customerSegment.findFirst({ where: { id: audience.segmentId ?? "", restaurantId } });
  if (!segment) throw new NotFoundError("The chosen segment no longer exists.");
  return segmentRulesSchema.parse(segment.rules);
}

export async function findAudience(restaurantId: string, raw: unknown, now = new Date()): Promise<CustomerFacts[]> {
  const audience = audienceSchema.parse(raw);
  const facts = await customerFacts(restaurantId, now, audience.mode === "SELECTED" ? audience.customerIds : undefined);
  if (audience.mode === "SEGMENT") return selectCustomers(facts, await rulesOf(restaurantId, audience), now);
  if (audience.mode === "LEVELS") return facts.filter((f) => audience.levelIds.includes(f.levelId ?? ""));
  return facts;
}

export const REASONS = {
  NO_CONSENT: "Has not allowed these messages", NO_CONTACT: "No address or number", SUSPENDED: "Membership is paused",
} as const;

/** Why a customer cannot get a message on one channel. Null means they can. */
export function blockedReason(customer: Pick<CustomerFacts, "email" | "phone" | "suspended" | "consents">, channel: MessageChannel, purpose: string): keyof typeof REASONS | null {
  if (customer.suspended) return "SUSPENDED";
  if (!permissionsFor(channel, purpose).every((p) => customer.consents.includes(p))) return "NO_CONSENT";
  if ((channel === "EMAIL" && !customer.email) || (channel === "WHATSAPP" && !customer.phone)) return "NO_CONTACT";
  return null;
}

export async function previewAudience(restaurantId: string, audience: unknown, channels: MessageChannel[]) {
  const people = await findAudience(restaurantId, audience);
  return {
    matched: people.length,
    channels: channels.map((channel) => {
      const reasons = people.map((p) => blockedReason(p, channel, "MARKETING"));
      return { channel, eligible: reasons.filter((r) => !r).length, excluded: (Object.keys(REASONS) as (keyof typeof REASONS)[]).map((r) => ({ reason: REASONS[r], count: reasons.filter((x) => x === r).length })).filter((r) => r.count) };
    }),
    sample: people.slice(0, 8).map((p) => ({ id: p.id, name: p.name ?? "Guest", orders: p.orders, spend: p.spend, lastOrderAt: p.lastOrderAt })),
  };
}
export type AudiencePreview = Awaited<ReturnType<typeof previewAudience>>;
