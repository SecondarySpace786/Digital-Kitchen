/**
 * Deterministic monetary calculation helpers for TableOS Point of Sale.
 * Pure functions safe for both browser previews and authoritative server calculations.
 */

export interface PosLineCalcInput {
  unitPrice: number;
  quantity: number;
  variantDelta?: number;
  modifiersTotal?: number;
  itemDiscount?: number;
}

export interface PosTotalsInput {
  lines: PosLineCalcInput[];
  discountType?: "NONE" | "FIXED" | "PERCENT";
  discountValue?: number;
  loyaltyDiscount?: number;
  taxRatePercent?: number;
  serviceChargePercent?: number;
  deliveryFee?: number;
  packagingFee?: number;
  tipAmount?: number;
  previouslyPaid?: number;
  cashReceived?: number;
}

export interface PosTotalsResult {
  itemCount: number;
  subtotal: number;
  itemDiscounts: number;
  billDiscount: number;
  loyaltyDiscount: number;
  totalDiscount: number;
  discountedSubtotal: number;
  taxAmount: number;
  serviceCharge: number;
  deliveryFee: number;
  packagingFee: number;
  tipAmount: number;
  grandTotal: number;
  previouslyPaid: number;
  outstandingAmount: number;
  cashReceived: number;
  changeReturned: number;
}

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export function calculatePosLineTotal(line: PosLineCalcInput): number {
  const unit =
    Math.max(0, Number(line.unitPrice) || 0) +
    (Number(line.variantDelta) || 0) +
    (Number(line.modifiersTotal) || 0);
  const qty = Math.max(0, Number(line.quantity) || 0);
  const gross = unit * qty;
  const disc = Math.min(gross, Math.max(0, Number(line.itemDiscount) || 0));
  return round2(gross - disc);
}

export function calculatePosTotals(input: PosTotalsInput): PosTotalsResult {
  let itemCount = 0;
  let grossSubtotal = 0;
  let itemDiscounts = 0;

  for (const line of input.lines) {
    const qty = Math.max(0, Number(line.quantity) || 0);
    const unit =
      Math.max(0, Number(line.unitPrice) || 0) +
      (Number(line.variantDelta) || 0) +
      (Number(line.modifiersTotal) || 0);
    const lineGross = unit * qty;
    const lineDisc = Math.min(lineGross, Math.max(0, Number(line.itemDiscount) || 0));
    itemCount += qty;
    grossSubtotal += lineGross;
    itemDiscounts += lineDisc;
  }

  const subtotal = round2(grossSubtotal);
  const afterItemDisc = Math.max(0, round2(subtotal - itemDiscounts));

  let billDiscount = 0;
  if (input.discountType === "PERCENT") {
    const pct = Math.min(100, Math.max(0, Number(input.discountValue) || 0));
    billDiscount = round2((afterItemDisc * pct) / 100);
  } else if (input.discountType === "FIXED") {
    billDiscount = Math.min(afterItemDisc, Math.max(0, Number(input.discountValue) || 0));
  }

  const afterBillDisc = Math.max(0, round2(afterItemDisc - billDiscount));
  const loyaltyDiscount = Math.min(
    afterBillDisc,
    Math.max(0, Number(input.loyaltyDiscount) || 0)
  );
  const discountedSubtotal = Math.max(0, round2(afterBillDisc - loyaltyDiscount));
  const totalDiscount = round2(itemDiscounts + billDiscount + loyaltyDiscount);

  const taxRate = Math.max(0, Number(input.taxRatePercent) || 0);
  const svcRate = Math.max(0, Number(input.serviceChargePercent) || 0);
  const taxAmount = round2((discountedSubtotal * taxRate) / 100);
  const serviceCharge = round2((discountedSubtotal * svcRate) / 100);
  const deliveryFee = round2(Math.max(0, Number(input.deliveryFee) || 0));
  const packagingFee = round2(Math.max(0, Number(input.packagingFee) || 0));
  const tipAmount = round2(Math.max(0, Number(input.tipAmount) || 0));

  const grandTotal = round2(
    discountedSubtotal + taxAmount + serviceCharge + deliveryFee + packagingFee + tipAmount
  );
  const previouslyPaid = round2(Math.max(0, Number(input.previouslyPaid) || 0));
  const outstandingAmount = Math.max(0, round2(grandTotal - previouslyPaid));
  const cashReceived = round2(Math.max(0, Number(input.cashReceived) || 0));
  const changeReturned =
    cashReceived > outstandingAmount ? round2(cashReceived - outstandingAmount) : 0;

  return {
    itemCount,
    subtotal,
    itemDiscounts: round2(itemDiscounts),
    billDiscount,
    loyaltyDiscount: round2(loyaltyDiscount),
    totalDiscount,
    discountedSubtotal,
    taxAmount,
    serviceCharge,
    deliveryFee,
    packagingFee,
    tipAmount,
    grandTotal,
    previouslyPaid,
    outstandingAmount,
    cashReceived,
    changeReturned,
  };
}

/**
 * Splits a grand total evenly across `parts`, adjusting the final share so
 * shares always sum to the exact total without rounding drift.
 */
export function splitAmountEqually(total: number, parts: number): number[] {
  const safeParts = Math.max(1, Math.min(20, Math.floor(parts)));
  const cleanTotal = round2(Math.max(0, total));
  const base = Math.floor((cleanTotal * 100) / safeParts) / 100;
  const shares = Array.from({ length: safeParts }, () => base);
  const used = round2(base * (safeParts - 1));
  shares[safeParts - 1] = round2(cleanTotal - used);
  return shares;
}

export const PKR_QUICK_AMOUNTS = [10, 20, 50, 100, 500, 1000, 5000] as const;
