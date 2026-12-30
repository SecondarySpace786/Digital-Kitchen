import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import {
  DEFAULT_LOYALTY_RULES,
  DEFAULT_MEMBERSHIP_TIERS,
  evaluateMembershipTier,
  formatMembershipId,
  generateReferralCode,
  reconcileLedgerBalance,
  type LoyaltyRulesConfig,
  type MembershipTierConfig,
} from "@/lib/loyalty/engine";
import type { CouponRule } from "@/lib/loyalty/coupons";

interface StoredLoyaltyData {
  rules: LoyaltyRulesConfig;
  tiers: MembershipTierConfig[];
  coupons: CouponRule[];
  rewards: Array<{
    id: string;
    name: string;
    pointsRequired: number;
    type: string;
    isActive: boolean;
  }>;
  stampCards: Array<{
    id: string;
    title: string;
    targetStamps: number;
    rewardText: string;
    isActive: boolean;
  }>;
}

const DEFAULT_STORED: StoredLoyaltyData = {
  rules: DEFAULT_LOYALTY_RULES,
  tiers: DEFAULT_MEMBERSHIP_TIERS,
  coupons: [],
  rewards: [],
  stampCards: [],
};

function readLoyaltyData(alertThresholds: unknown): StoredLoyaltyData {
  const root =
    alertThresholds && typeof alertThresholds === "object" && !Array.isArray(alertThresholds)
      ? (alertThresholds as Record<string, unknown>)
      : {};
  const raw =
    root.loyaltyProgram && typeof root.loyaltyProgram === "object" && !Array.isArray(root.loyaltyProgram)
      ? (root.loyaltyProgram as Partial<StoredLoyaltyData>)
      : {};
  return {
    rules: { ...DEFAULT_LOYALTY_RULES, ...(raw.rules ?? {}) },
    tiers: Array.isArray(raw.tiers) && raw.tiers.length > 0 ? raw.tiers : DEFAULT_MEMBERSHIP_TIERS,
    coupons: Array.isArray(raw.coupons) ? raw.coupons : [],
    rewards: Array.isArray(raw.rewards) ? raw.rewards : [],
    stampCards: Array.isArray(raw.stampCards) ? raw.stampCards : [],
  };
}

export async function GET() {
  await connection();
  try {
    const session = await requireApiPermission("customers.view");
    const [restaurant, customers, transactions, orderSpend] = await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: session.restaurantId },
        select: { name: true, currency: true, alertThresholds: true },
      }),
      prisma.customer.findMany({
        where: { restaurantId: session.restaurantId },
        orderBy: { loyaltyPoints: "desc" },
        take: 200,
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          loyaltyPoints: true,
          totalVisits: true,
          createdAt: true,
        },
      }),
      prisma.loyaltyTransaction.findMany({
        where: { restaurantId: session.restaurantId },
        orderBy: { createdAt: "desc" },
        take: 150,
        include: {
          customer: { select: { name: true } },
          order: { select: { orderNumber: true } },
        },
      }),
      prisma.order.groupBy({
        by: ["customerId"],
        where: {
          restaurantId: session.restaurantId,
          customerId: { not: null },
          status: { not: "CANCELLED" },
        },
        _sum: { totalAmount: true },
        _count: { id: true },
      }),
    ]);

    const stored = readLoyaltyData(restaurant?.alertThresholds);
    const spendMap = new Map(
      orderSpend.map((row) => [
        row.customerId!,
        { spend: Number(row._sum.totalAmount ?? 0), orders: row._count.id },
      ])
    );

    const members = customers.map((c, idx) => {
      const stats = spendMap.get(c.id) ?? { spend: 0, orders: c.totalVisits };
      const tier = evaluateMembershipTier(stats.spend, stats.orders, stored.tiers);
      return {
        id: c.id,
        membershipId: formatMembershipId(idx + 1),
        referralCode: generateReferralCode(c.name, c.id),
        name: c.name ?? "Guest",
        email: c.email,
        phone: c.phone,
        loyaltyPoints: c.loyaltyPoints,
        totalVisits: c.totalVisits,
        totalSpend: Math.round(stats.spend * 100) / 100,
        tier: tier.current,
        nextTier: tier.next,
        spendRemaining: tier.spendRemaining,
        progressPercent: tier.progressPercent,
        joinedAt: c.createdAt.toISOString(),
      };
    });

    const totalIssued = transactions
      .filter((t) => t.pointsDelta > 0)
      .reduce((s, t) => s + t.pointsDelta, 0);
    const totalRedeemed = Math.abs(
      transactions
        .filter((t) => t.pointsDelta < 0)
        .reduce((s, t) => s + t.pointsDelta, 0)
    );
    const availablePoints = customers.reduce((s, c) => s + c.loyaltyPoints, 0);

    return NextResponse.json({
      restaurantName: restaurant?.name ?? "Restaurant",
      currency: restaurant?.currency ?? "PKR",
      ...stored,
      members,
      transactions: transactions.map((t) => ({
        id: t.id,
        customerName: t.customer.name ?? "Guest",
        orderNumber: t.order?.orderNumber ?? null,
        pointsDelta: t.pointsDelta,
        reason: t.reason,
        createdAt: t.createdAt.toISOString(),
      })),
      kpis: {
        totalMembers: customers.length,
        returningMembers: customers.filter((c) => c.totalVisits >= 2).length,
        totalIssued,
        totalRedeemed,
        availablePoints,
        ledgerReconciledBalance: reconcileLedgerBalance(transactions),
        estimatedRewardValue: Math.round(availablePoints * stored.rules.pointValue * 100) / 100,
        activeCoupons: stored.coupons.filter((c) => c.isActive).length,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const patchSchema = z.object({
  rules: z.record(z.string(), z.unknown()).optional(),
  tiers: z.array(z.any()).optional(),
  coupons: z.array(z.any()).optional(),
  rewards: z.array(z.any()).optional(),
  stampCards: z.array(z.any()).optional(),
});

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("settings.manage");
    const body = patchSchema.parse(await request.json());

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: { alertThresholds: true },
    });
    const root =
      restaurant?.alertThresholds && typeof restaurant.alertThresholds === "object" && !Array.isArray(restaurant.alertThresholds)
        ? { ...(restaurant.alertThresholds as Record<string, unknown>) }
        : {};
    const current = readLoyaltyData(root);

    const next: StoredLoyaltyData = {
      rules: body.rules ? ({ ...current.rules, ...body.rules } as LoyaltyRulesConfig) : current.rules,
      tiers: (body.tiers as MembershipTierConfig[] | undefined) ?? current.tiers,
      coupons: (body.coupons as CouponRule[] | undefined) ?? current.coupons,
      rewards: (body.rewards as StoredLoyaltyData["rewards"] | undefined) ?? current.rewards,
      stampCards: (body.stampCards as StoredLoyaltyData["stampCards"] | undefined) ?? current.stampCards,
    };

    root.loyaltyProgram = next;

    await prisma.restaurant.update({
      where: { id: session.restaurantId },
      data: { alertThresholds: root as object },
    });

    return NextResponse.json({ saved: true, ...DEFAULT_STORED, ...next });
  } catch (error) {
    return handleApiError(error);
  }
}
