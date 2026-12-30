import { billTotals } from "@/lib/bill-totals";
import { fromMinor, sumMoney, toMinor } from "@/lib/finance/money";

export interface Discount {
  type: "PERCENT" | "FIXED";
  value: number;
}

export interface TotalsInput {
  lines: { unitPrice: number; quantity: number }[];
  discount?: Discount | null;
  loyaltyPercent?: number;
  /** Offers, coupons and rewards already worked out by the server. */
  benefitDiscount?: number;
  taxRate: number;
  serviceRate: number;
  deliveryFee?: number;
  tip?: number;
}

const percentOf = (amount: number, percent: number) => fromMinor(Math.round((toMinor(amount) * percent) / 100));

export const lineTotal = (unitPrice: number, quantity: number) => fromMinor(toMinor(unitPrice) * quantity);

/** `total` is the bill and is what gets booked as a sale. `payable` adds the tip, which is owed to staff. */
export function posTotals(input: TotalsInput) {
  const subtotal = sumMoney(input.lines.map((l) => lineTotal(l.unitPrice, l.quantity)));
  const loyaltyDiscount = Math.min(subtotal, input.benefitDiscount ?? percentOf(subtotal, input.loyaltyPercent ?? 0));
  const discountable = sumMoney([subtotal, -loyaltyDiscount]);
  const asked = !input.discount
    ? 0
    : input.discount.type === "PERCENT"
      ? percentOf(discountable, Math.min(100, input.discount.value))
      : input.discount.value;
  const manualDiscount = Math.max(0, Math.min(asked, discountable));
  const discount = sumMoney([loyaltyDiscount, manualDiscount]);
  const bill = billTotals(subtotal, discount, input.taxRate, input.serviceRate);
  const deliveryFee = input.deliveryFee ?? 0;
  const total = sumMoney([bill.totalAmount, deliveryFee]);
  const tip = input.tip ?? 0;
  return {
    itemCount: input.lines.reduce((sum, l) => sum + l.quantity, 0),
    subtotal,
    loyaltyDiscount,
    manualDiscount,
    discount,
    tax: bill.taxAmount,
    serviceCharge: bill.serviceCharge,
    deliveryFee,
    total,
    tip,
    payable: sumMoney([total, tip]),
  };
}

export type PosTotals = ReturnType<typeof posTotals>;
