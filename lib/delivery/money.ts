import { fromMinor, sumMoney, toMinor } from "@/lib/finance/money";

/** What is still to be collected, and the change for what was handed over. */
export function cashAtDoor(total: number, alreadyPaid: number, received: number): { due: number; change: number; short: number } {
  const due = Math.max(0, toMinor(total) - toMinor(alreadyPaid));
  const difference = toMinor(received) - due;
  return { due: fromMinor(due), change: fromMinor(Math.max(0, difference)), short: fromMinor(Math.max(0, -difference)) };
}

export const PAY_MODELS = {
  SALARY: "Monthly salary only",
  PER_DELIVERY: "Fixed amount per delivery",
  DISTANCE: "By distance",
  PERCENT: "Share of the delivery fee",
  HYBRID: "Combination",
} as const;
export type PayModel = keyof typeof PAY_MODELS;

export interface PayRule {
  payModel: PayModel;
  perDelivery: number;
  perKm: number;
  includedKm: number;
  feePercent: number;
}

/** Uses the full delivery fee, so a free-delivery offer never lowers what the rider earns. */
export function earningFor(rule: PayRule, trip: { km: number | null; originalFee: number }): number {
  const fixed = toMinor(rule.perDelivery);
  const distance = Math.round(Math.max(0, (trip.km ?? 0) - rule.includedKm) * toMinor(rule.perKm));
  const share = Math.round((toMinor(trip.originalFee) * rule.feePercent) / 100);
  switch (rule.payModel) {
    case "SALARY": return 0;
    case "PER_DELIVERY": return fromMinor(fixed);
    case "DISTANCE": return fromMinor(fixed + distance);
    case "PERCENT": return fromMinor(share);
    case "HYBRID": return fromMinor(fixed + distance + share);
  }
}

export interface SettlementFacts {
  opening: number;
  collected: number;
  submitted: number;
  adjustments: number;
  earnings: number;
  tips: number;
  bonuses: number;
  deductions: number;
  mode: "GROSS" | "NET";
  /** False when salaries pay the earnings, so they are not paid here a second time. */
  payEarnings: boolean;
}

/** Cash owed to the restaurant and pay owed to the rider stay apart. Only a net settlement offsets them. */
export function settle(f: SettlementFacts) {
  const cashDue = sumMoney([f.opening, f.collected, f.adjustments, -f.submitted]);
  const earned = sumMoney([f.earnings, f.tips, f.bonuses, -f.deductions]);
  const earningsDue = f.payEarnings ? earned : 0;
  const kept = f.mode === "NET" ? Math.max(0, Math.min(cashDue, earningsDue)) : 0;
  return {
    cashDue,
    earned,
    earningsDue,
    /** Earnings the rider takes out of the cash they hold. */
    kept,
    cashToHandIn: sumMoney([cashDue, -kept]),
    earningsToPay: sumMoney([earningsDue, -kept]),
  };
}
