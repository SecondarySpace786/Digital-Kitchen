/**
 * Phase 07 — Coupons, Discounts & Happy Hour Validation Engine
 */

export type CouponDiscountType =
  | "PERCENT"
  | "FIXED"
  | "BOGO"
  | "FREE_DELIVERY"
  | "FREE_DISH";

export interface CouponRule {
  id: string;
  code: string;
  name: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minOrderAmount: number;
  maxDiscountCap?: number | null;
  startsAt?: string | null;
  expiresAt?: string | null;
  totalUsageLimit?: number | null;
  totalUsedCount?: number;
  perCustomerLimit?: number | null;
  customerUsedCount?: number;
  eligibleTiers?: string[];
  combinable?: boolean;
  isActive: boolean;
}

export interface CouponValidationResult {
  valid: boolean;
  error?: string;
  discountAmount: number;
  finalSubtotal: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function validateAndApplyCoupon(
  coupon: CouponRule | null | undefined,
  context: {
    subtotal: number;
    deliveryFee?: number;
    customerTierId?: string;
    hasExistingDiscount?: boolean;
    nowMs?: number;
  }
): CouponValidationResult {
  const subtotal = Math.max(0, context.subtotal);
  if (!coupon || !coupon.isActive) {
    return { valid: false, error: "Invalid or inactive coupon code.", discountAmount: 0, finalSubtotal: subtotal };
  }

  const now = context.nowMs ?? Date.now();
  if (coupon.startsAt && now < new Date(coupon.startsAt).getTime()) {
    return { valid: false, error: "This coupon is not active yet.", discountAmount: 0, finalSubtotal: subtotal };
  }
  if (coupon.expiresAt && now > new Date(coupon.expiresAt).getTime()) {
    return { valid: false, error: "This coupon has expired.", discountAmount: 0, finalSubtotal: subtotal };
  }
  if (subtotal < coupon.minOrderAmount) {
    return {
      valid: false,
      error: `Minimum order of ${coupon.minOrderAmount} required for this coupon.`,
      discountAmount: 0,
      finalSubtotal: subtotal,
    };
  }
  if (
    coupon.totalUsageLimit != null &&
    (coupon.totalUsedCount ?? 0) >= coupon.totalUsageLimit
  ) {
    return { valid: false, error: "Coupon usage limit has been reached.", discountAmount: 0, finalSubtotal: subtotal };
  }
  if (
    coupon.perCustomerLimit != null &&
    (coupon.customerUsedCount ?? 0) >= coupon.perCustomerLimit
  ) {
    return { valid: false, error: "You have already used this coupon.", discountAmount: 0, finalSubtotal: subtotal };
  }
  if (
    coupon.eligibleTiers &&
    coupon.eligibleTiers.length > 0 &&
    context.customerTierId &&
    !coupon.eligibleTiers.includes(context.customerTierId)
  ) {
    return { valid: false, error: "Your membership tier is not eligible for this coupon.", discountAmount: 0, finalSubtotal: subtotal };
  }
  if (context.hasExistingDiscount && coupon.combinable === false) {
    return { valid: false, error: "This coupon cannot be combined with another discount.", discountAmount: 0, finalSubtotal: subtotal };
  }

  let discount = 0;
  switch (coupon.discountType) {
    case "PERCENT":
      discount = (subtotal * Math.max(0, coupon.discountValue)) / 100;
      break;
    case "FIXED":
    case "BOGO":
    case "FREE_DISH":
      discount = Math.max(0, coupon.discountValue);
      break;
    case "FREE_DELIVERY":
      discount = Math.max(0, context.deliveryFee ?? coupon.discountValue);
      break;
  }

  if (coupon.maxDiscountCap != null && coupon.maxDiscountCap > 0) {
    discount = Math.min(discount, coupon.maxDiscountCap);
  }
  discount = round2(Math.min(subtotal + (context.deliveryFee ?? 0), discount));

  return {
    valid: true,
    discountAmount: discount,
    finalSubtotal: round2(Math.max(0, subtotal - Math.min(subtotal, discount))),
  };
}
