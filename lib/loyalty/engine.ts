/**
 * Phase 07 — Centralized Loyalty Points, Membership Tiers, Stamp Cards & Referrals Engine
 *
 * Pure, deterministic, decimal-safe domain logic with zero browser/Prisma dependencies.
 */

export interface LoyaltyRulesConfig {
  enabled: boolean;
  /** Eligible spending amount required to earn `pointsPerUnit` points (e.g. PKR 100). */
  spendUnit: number;
  /** Points earned per `spendUnit` (e.g. 1). */
  pointsPerUnit: number;
  /** Value of 1 loyalty point in restaurant currency when redeemed (e.g. PKR 1). */
  pointValue: number;
  minOrderAmount: number;
  maxPointsPerOrder: number;
  maxPointsPerDay: number;
  minRedeemPoints: number;
  maxRedeemPercentOfBill: number;
  pointsExpiryDays: number;
  includeTax: boolean;
  includeServiceCharge: boolean;
  includeDeliveryFee: boolean;
  /** Tips are excluded by default per business policy. */
  includeTip: boolean;
  reviewRewardPoints: number;
  firstOrderBonusPoints: number;
  birthdayBonusPoints: number;
  referralReferrerPoints: number;
  referralRefereeDiscountPercent: number;
}

export const DEFAULT_LOYALTY_RULES: LoyaltyRulesConfig = {
  enabled: true,
  spendUnit: 100,
  pointsPerUnit: 1,
  pointValue: 1,
  minOrderAmount: 0,
  maxPointsPerOrder: 5000,
  maxPointsPerDay: 10000,
  minRedeemPoints: 50,
  maxRedeemPercentOfBill: 50,
  pointsExpiryDays: 365,
  includeTax: false,
  includeServiceCharge: false,
  includeDeliveryFee: false,
  includeTip: false,
  reviewRewardPoints: 5,
  firstOrderBonusPoints: 25,
  birthdayBonusPoints: 100,
  referralReferrerPoints: 100,
  referralRefereeDiscountPercent: 10,
};

export interface MembershipTierConfig {
  id: string;
  name: string;
  minSpend: number;
  minOrders: number;
  pointsMultiplier: number;
  discountPercent: number;
  freeDelivery: boolean;
  accentColor: string;
}

export const DEFAULT_MEMBERSHIP_TIERS: MembershipTierConfig[] = [
  { id: "bronze", name: "Bronze", minSpend: 0, minOrders: 0, pointsMultiplier: 1, discountPercent: 0, freeDelivery: false, accentColor: "#92400e" },
  { id: "silver", name: "Silver", minSpend: 10000, minOrders: 5, pointsMultiplier: 1.25, discountPercent: 0, freeDelivery: false, accentColor: "#64748b" },
  { id: "gold", name: "Gold", minSpend: 25000, minOrders: 12, pointsMultiplier: 1.5, discountPercent: 5, freeDelivery: false, accentColor: "#d97706" },
  { id: "platinum", name: "Platinum", minSpend: 50000, minOrders: 25, pointsMultiplier: 2, discountPercent: 10, freeDelivery: true, accentColor: "#334155" },
  { id: "vip", name: "VIP", minSpend: 100000, minOrders: 50, pointsMultiplier: 2.5, discountPercent: 15, freeDelivery: true, accentColor: "#18181b" },
];

export interface OrderEarningInput {
  subtotal: number;
  discountAmount?: number;
  taxAmount?: number;
  serviceCharge?: number;
  deliveryFee?: number;
  tipAmount?: number;
  tierMultiplier?: number;
  alreadyEarnedToday?: number;
  isFirstOrder?: boolean;
  isRefunded?: boolean;
}

export function calculateEligibleSpend(
  input: OrderEarningInput,
  config: LoyaltyRulesConfig = DEFAULT_LOYALTY_RULES
): number {
  if (input.isRefunded) return 0;
  let base = Math.max(0, input.subtotal - Math.max(0, input.discountAmount ?? 0));
  if (config.includeTax) base += Math.max(0, input.taxAmount ?? 0);
  if (config.includeServiceCharge) base += Math.max(0, input.serviceCharge ?? 0);
  if (config.includeDeliveryFee) base += Math.max(0, input.deliveryFee ?? 0);
  if (config.includeTip) base += Math.max(0, input.tipAmount ?? 0);
  return Math.round((base + Number.EPSILON) * 100) / 100;
}

export function calculateEarnedPoints(
  input: OrderEarningInput,
  config: LoyaltyRulesConfig = DEFAULT_LOYALTY_RULES
): { eligibleSpend: number; basePoints: number; bonusPoints: number; totalPoints: number } {
  if (!config.enabled || input.isRefunded) {
    return { eligibleSpend: 0, basePoints: 0, bonusPoints: 0, totalPoints: 0 };
  }

  const eligibleSpend = calculateEligibleSpend(input, config);
  if (eligibleSpend < config.minOrderAmount || config.spendUnit <= 0) {
    return { eligibleSpend, basePoints: 0, bonusPoints: 0, totalPoints: 0 };
  }

  const multiplier = Math.max(1, input.tierMultiplier ?? 1);
  const rawBase = Math.floor((eligibleSpend / config.spendUnit) * config.pointsPerUnit * multiplier);
  const cappedOrder = Math.min(rawBase, Math.max(0, config.maxPointsPerOrder));
  const dailyRemaining = Math.max(0, config.maxPointsPerDay - Math.max(0, input.alreadyEarnedToday ?? 0));
  const basePoints = Math.min(cappedOrder, dailyRemaining);
  const bonusPoints = input.isFirstOrder ? Math.max(0, config.firstOrderBonusPoints) : 0;

  return {
    eligibleSpend,
    basePoints,
    bonusPoints,
    totalPoints: basePoints + bonusPoints,
  };
}

export function calculateMaxRedeemablePoints(
  availablePoints: number,
  billSubtotal: number,
  config: LoyaltyRulesConfig = DEFAULT_LOYALTY_RULES
): { maxPoints: number; maxCurrencyValue: number; eligible: boolean } {
  if (!config.enabled || availablePoints < config.minRedeemPoints || billSubtotal <= 0) {
    return { maxPoints: 0, maxCurrencyValue: 0, eligible: false };
  }

  const maxBillDiscount = (billSubtotal * Math.min(100, Math.max(0, config.maxRedeemPercentOfBill))) / 100;
  const maxByBill = config.pointValue > 0 ? Math.floor(maxBillDiscount / config.pointValue) : 0;
  const maxPoints = Math.min(Math.floor(availablePoints), maxByBill);
  const maxCurrencyValue = Math.round(maxPoints * config.pointValue * 100) / 100;

  return {
    maxPoints,
    maxCurrencyValue,
    eligible: maxPoints >= config.minRedeemPoints,
  };
}

/**
 * Reconciles a customer's stored balance against an authoritative ledger of transactions.
 */
export function reconcileLedgerBalance(
  transactions: readonly { pointsDelta: number }[]
): number {
  return transactions.reduce((sum, tx) => sum + tx.pointsDelta, 0);
}

/**
 * Determines current membership tier and exact progress toward the next tier.
 */
export function evaluateMembershipTier(
  totalSpend: number,
  completedOrders: number,
  tiers: readonly MembershipTierConfig[] = DEFAULT_MEMBERSHIP_TIERS
): {
  current: MembershipTierConfig;
  next: MembershipTierConfig | null;
  spendRemaining: number;
  progressPercent: number;
} {
  const sorted = [...tiers].sort((a, b) => a.minSpend - b.minSpend);
  let current = sorted[0];
  let next: MembershipTierConfig | null = null;

  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    if (totalSpend >= t.minSpend && completedOrders >= t.minOrders) {
      current = t;
      next = sorted[i + 1] ?? null;
    } else if (!next) {
      next = t;
      break;
    }
  }

  if (!next) {
    return { current, next: null, spendRemaining: 0, progressPercent: 100 };
  }

  const span = Math.max(1, next.minSpend - current.minSpend);
  const done = Math.max(0, totalSpend - current.minSpend);
  return {
    current,
    next,
    spendRemaining: Math.max(0, Math.round((next.minSpend - totalSpend) * 100) / 100),
    progressPercent: Math.min(100, Math.round((done / span) * 100)),
  };
}

/**
 * Allocates loyalty points across split-bill participants strictly by their attributed spend,
 * preventing full-bill points duplication.
 */
export function allocateSplitBillPoints(
  participants: readonly { id: string; attributedSpend: number }[],
  config: LoyaltyRulesConfig = DEFAULT_LOYALTY_RULES
): Array<{ id: string; points: number }> {
  return participants.map((p) => ({
    id: p.id,
    points: calculateEarnedPoints({ subtotal: Math.max(0, p.attributedSpend) }, config).totalPoints,
  }));
}

/**
 * Generates an opaque, human-readable membership ID (contains NO PII/email/phone).
 */
export function formatMembershipId(sequence: number): string {
  return `MEM-${String(Math.max(1, Math.floor(sequence))).padStart(6, "0")}`;
}

/**
 * Generates a unique referral code using only first-name prefix + random/deterministic suffix.
 */
export function generateReferralCode(name: string | null | undefined, suffix: string): string {
  const clean = (name ?? "GUEST").replace(/[^a-zA-Z]/g, "").toUpperCase().slice(0, 6) || "GUEST";
  const tail = suffix.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(-4).padStart(4, "0");
  return `${clean}-${tail}`;
}

export function validateReferral(params: {
  referrerCustomerId: string;
  refereeCustomerId: string;
  existingReferralCount: number;
  orderCompleted: boolean;
}): { valid: boolean; reason?: string } {
  if (params.referrerCustomerId === params.refereeCustomerId) {
    return { valid: false, reason: "Self-referrals are not allowed." };
  }
  if (params.existingReferralCount > 0) {
    return { valid: false, reason: "Referral reward was already issued for this customer." };
  }
  if (!params.orderCompleted) {
    return { valid: false, reason: "Referral rewards unlock after an eligible completed order." };
  }
  return { valid: true };
}

export function evaluateStampCard(
  currentStamps: number,
  targetStamps: number,
  qualifyingNewStamps: number,
  repeatable = true
): { nextStamps: number; rewardsEarned: number } {
  const target = Math.max(1, Math.floor(targetStamps));
  const total = Math.max(0, currentStamps) + Math.max(0, qualifyingNewStamps);
  if (!repeatable) {
    const earned = currentStamps < target && total >= target ? 1 : 0;
    return { nextStamps: Math.min(target, total), rewardsEarned: earned };
  }
  return {
    nextStamps: total % target,
    rewardsEarned: Math.floor(total / target),
  };
}
