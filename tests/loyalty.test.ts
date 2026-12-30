import test from "node:test";
import assert from "node:assert/strict";
import {
  allocateSplitBillPoints,
  calculateEarnedPoints,
  calculateMaxRedeemablePoints,
  DEFAULT_LOYALTY_RULES,
  evaluateMembershipTier,
  evaluateStampCard,
  formatMembershipId,
  generateReferralCode,
  reconcileLedgerBalance,
  validateReferral,
} from "../lib/loyalty/engine";
import { validateAndApplyCoupon } from "../lib/loyalty/coupons";
import { evaluateSegment, renderMessageTemplate } from "../lib/loyalty/automation";

test("calculateEarnedPoints awards 1 point per PKR 100 and excludes tips by default", () => {
  const res = calculateEarnedPoints(
    { subtotal: 2500, tipAmount: 500, taxAmount: 300 },
    DEFAULT_LOYALTY_RULES
  );
  assert.equal(res.eligibleSpend, 2500);
  assert.equal(res.totalPoints, 25);
});

test("calculateMaxRedeemablePoints caps redemption cleanly", () => {
  const res = calculateMaxRedeemablePoints(500, 400, DEFAULT_LOYALTY_RULES);
  assert.equal(res.maxPoints, 200);
  assert.equal(res.maxCurrencyValue, 200);
  assert.equal(res.eligible, true);
});

test("reconcileLedgerBalance matches authoritative transaction sum", () => {
  assert.equal(reconcileLedgerBalance([{ pointsDelta: 500 }, { pointsDelta: -200 }]), 300);
});

test("evaluateMembershipTier upgrades accurately and calculates progress", () => {
  const gold = evaluateMembershipTier(18500, 10);
  assert.equal(gold.current.id, "silver");
  assert.equal(gold.next?.id, "gold");
  assert.equal(gold.spendRemaining, 6500);
});

test("allocateSplitBillPoints prevents duplicate full-bill points", () => {
  const alloc = allocateSplitBillPoints([
    { id: "a", attributedSpend: 1000 },
    { id: "b", attributedSpend: 1500 },
    { id: "c", attributedSpend: 500 },
  ]);
  assert.deepEqual(alloc, [
    { id: "a", points: 10 },
    { id: "b", points: 15 },
    { id: "c", points: 5 },
  ]);
});

test("validateReferral blocks self-referrals and duplicates", () => {
  assert.equal(
    validateReferral({ referrerCustomerId: "c1", refereeCustomerId: "c1", existingReferralCount: 0, orderCompleted: true }).valid,
    false
  );
  assert.equal(
    validateReferral({ referrerCustomerId: "c1", refereeCustomerId: "c2", existingReferralCount: 1, orderCompleted: true }).valid,
    false
  );
  assert.equal(
    validateReferral({ referrerCustomerId: "c1", refereeCustomerId: "c2", existingReferralCount: 0, orderCompleted: true }).valid,
    true
  );
});

test("evaluateStampCard issues reward once per completed target", () => {
  assert.deepEqual(evaluateStampCard(4, 5, 1, true), { nextStamps: 0, rewardsEarned: 1 });
  assert.deepEqual(evaluateStampCard(4, 5, 2, false), { nextStamps: 5, rewardsEarned: 1 });
});

test("validateAndApplyCoupon enforces minimum order, cap, expiry and limits", () => {
  const coupon = {
    id: "c1",
    code: "WELCOME20",
    name: "Welcome 20%",
    discountType: "PERCENT" as const,
    discountValue: 20,
    minOrderAmount: 1000,
    maxDiscountCap: 500,
    totalUsageLimit: 100,
    totalUsedCount: 5,
    perCustomerLimit: 1,
    customerUsedCount: 0,
    combinable: false,
    isActive: true,
  };

  assert.equal(validateAndApplyCoupon(coupon, { subtotal: 500 }).valid, false);
  const ok = validateAndApplyCoupon(coupon, { subtotal: 4000 });
  assert.equal(ok.valid, true);
  assert.equal(ok.discountAmount, 500);
  assert.equal(ok.finalSubtotal, 3500);

  assert.equal(validateAndApplyCoupon(coupon, { subtotal: 2000, hasExistingDiscount: true }).valid, false);
});

test("evaluateSegment filters opted-in recipients and renderMessageTemplate flags missing keys", () => {
  const res = evaluateSegment(
    [
      { id: "1", name: "Ali", totalVisits: 6, totalSpend: 15000, loyaltyPoints: 200, daysSinceLastVisit: 40, marketingOptIn: true },
      { id: "2", name: "Sara", totalVisits: 6, totalSpend: 15000, loyaltyPoints: 200, daysSinceLastVisit: 40, marketingOptIn: false },
    ],
    { id: "wb", name: "Winback", inactiveDays: 30, minVisits: 5 }
  );
  assert.equal(res.matching.length, 2);
  assert.equal(res.optedInRecipients.length, 1);
  assert.equal(res.excludedOptOutCount, 1);

  const tpl = renderMessageTemplate("Hi {{customer_name}}, use {{coupon_code}}!", { customer_name: "Ali" });
  assert.deepEqual(tpl.missingPlaceholders, ["coupon_code"]);
  assert.equal(formatMembershipId(125), "MEM-000125");
  assert.equal(generateReferralCode("Bashir", "7k92"), "BASHIR-7K92");
});
