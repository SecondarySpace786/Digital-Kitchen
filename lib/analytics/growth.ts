import { percent, roundMoney } from "@/lib/finance/money";

export interface Growth {
  value: number;
  previous: number;
  difference: number;
  /** Null when there is nothing to compare with, because growth from zero has no percentage. */
  change: number | null;
}

export function growth(value: number, previous: number): Growth {
  const difference = roundMoney(value - previous);
  return { value, previous, difference, change: previous ? percent(difference, Math.abs(previous)) : null };
}

/** Food cost, waste and refunds going up is bad news; sales going up is good news. */
export function tone(change: number | null, lowerIsBetter = false): "good" | "bad" | "flat" {
  if (!change) return "flat";
  return change > 0 === !lowerIsBetter ? "good" : "bad";
}
