export type SplitBillMode =
  | "FULL"
  | "EQUAL"
  | "MY_ITEMS"
  | "SELECTED_ITEMS"
  | "CUSTOM"
  | "FOR_GUEST"
  | "SPLIT_SHARED";

export interface SplitLineItem {
  id: string;
  label: string;
  amount: number;
  guestName: string;
  isMine: boolean;
  isShared?: boolean;
}

export interface SplitBillInput {
  mode: SplitBillMode;
  items: readonly SplitLineItem[];
  billSubtotal: number;
  billTax: number;
  billServiceCharge: number;
  billDiscount: number;
  paidAmount: number;
  splitWays: number;
  selectedItemIds?: readonly string[];
  targetGuestName?: string;
  customAmount?: number;
  tipPercent?: number;
  customTipAmount?: number;
}

export interface SplitBillResult {
  mode: SplitBillMode;
  originalBill: number;
  paidAmount: number;
  remainingBill: number;
  allocatedSubtotal: number;
  allocatedTax: number;
  allocatedServiceCharge: number;
  allocatedDiscount: number;
  basePayable: number;
  tipAmount: number;
  finalPayable: number;
  warnings: string[];
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Decimal-safe, deterministic split-bill calculator supporting all 7 Phase 06 modes.
 * Allocates tax, service charge, and discount proportionally and never exceeds remaining balance.
 */
export function calculateSplitBill(input: SplitBillInput): SplitBillResult {
  const originalBill = round2(
    Math.max(0, input.billSubtotal + input.billTax + input.billServiceCharge - input.billDiscount)
  );
  const paidAmount = round2(clamp(input.paidAmount, 0, originalBill));
  const remainingBill = round2(Math.max(0, originalBill - paidAmount));
  const warnings: string[] = [];

  const safeSubtotal = Math.max(0, input.billSubtotal);
  let shareSubtotal = safeSubtotal;
  let explicitBase: number | null = null;

  switch (input.mode) {
    case "FULL": {
      explicitBase = remainingBill;
      break;
    }
    case "EQUAL": {
      const ways = Math.max(1, Math.floor(input.splitWays || 1));
      explicitBase = round2(remainingBill / ways);
      break;
    }
    case "MY_ITEMS": {
      shareSubtotal = input.items
        .filter((i) => i.isMine)
        .reduce((sum, i) => sum + Math.max(0, i.amount), 0);
      break;
    }
    case "SELECTED_ITEMS": {
      const chosen = new Set(input.selectedItemIds ?? []);
      shareSubtotal = input.items
        .filter((i) => chosen.has(i.id))
        .reduce((sum, i) => sum + Math.max(0, i.amount), 0);
      break;
    }
    case "FOR_GUEST": {
      const target = (input.targetGuestName ?? "").trim().toLowerCase();
      shareSubtotal = input.items
        .filter((i) => i.guestName.trim().toLowerCase() === target)
        .reduce((sum, i) => sum + Math.max(0, i.amount), 0);
      break;
    }
    case "SPLIT_SHARED": {
      const ways = Math.max(1, Math.floor(input.splitWays || 1));
      const myOwn = input.items
        .filter((i) => i.isMine && !i.isShared)
        .reduce((sum, i) => sum + Math.max(0, i.amount), 0);
      const sharedTotal = input.items
        .filter((i) => i.isShared)
        .reduce((sum, i) => sum + Math.max(0, i.amount), 0);
      shareSubtotal = myOwn + sharedTotal / ways;
      break;
    }
    case "CUSTOM": {
      const raw = Number(input.customAmount ?? 0);
      if (!Number.isFinite(raw) || raw < 0) {
        explicitBase = 0;
        warnings.push("Enter a valid positive amount.");
      } else if (raw > remainingBill) {
        explicitBase = remainingBill;
        warnings.push("Amount capped at remaining balance to prevent overpayment.");
      } else {
        explicitBase = round2(raw);
      }
      break;
    }
  }

  let ratio = safeSubtotal > 0 ? clamp(shareSubtotal / safeSubtotal, 0, 1) : 1;
  if (explicitBase !== null && originalBill > 0) {
    ratio = clamp(explicitBase / originalBill, 0, 1);
  }

  const allocatedSubtotal = round2(safeSubtotal * ratio);
  const allocatedTax = round2(input.billTax * ratio);
  const allocatedServiceCharge = round2(input.billServiceCharge * ratio);
  const allocatedDiscount = round2(input.billDiscount * ratio);

  const computedBase =
    explicitBase !== null
      ? round2(clamp(explicitBase, 0, remainingBill))
      : round2(
          clamp(
            allocatedSubtotal + allocatedTax + allocatedServiceCharge - allocatedDiscount,
            0,
            remainingBill
          )
        );

  const tipAmount =
    typeof input.customTipAmount === "number" && input.customTipAmount > 0
      ? round2(input.customTipAmount)
      : input.tipPercent && input.tipPercent > 0
        ? round2((computedBase * input.tipPercent) / 100)
        : 0;

  return {
    mode: input.mode,
    originalBill,
    paidAmount,
    remainingBill,
    allocatedSubtotal,
    allocatedTax,
    allocatedServiceCharge,
    allocatedDiscount,
    basePayable: computedBase,
    tipAmount,
    finalPayable: round2(computedBase + tipAmount),
    warnings,
  };
}

/**
 * Ensures equal split amounts sum EXACTLY to totalAmount (assigning remainder pennies to the first shares).
 */
export function distributeEqualShares(totalAmount: number, ways: number): number[] {
  const n = Math.max(1, Math.floor(ways || 1));
  const cents = Math.round(Math.max(0, totalAmount) * 100);
  const base = Math.floor(cents / n);
  const rem = cents - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < rem ? 1 : 0)) / 100);
}
