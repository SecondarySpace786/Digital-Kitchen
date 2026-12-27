import { round } from "./units";

export function recipeCost(
  lines: { quantity: number; unitCost: number }[],
  { wastagePercent = 0, packagingCost = 0 }: { wastagePercent?: number; packagingCost?: number } = {}
): number {
  const ingredients = lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
  return round(ingredients * (1 + wastagePercent / 100) + packagingCost, 2);
}

/** Gross, not net: rent, wages and other overheads are not included. */
export function profit(netPrice: number, cost: number) {
  const grossProfit = round(netPrice - cost, 2);
  const share = (part: number) => (netPrice > 0 ? round((part / netPrice) * 100, 2) : null);
  return { grossProfit, margin: share(grossProfit), foodCost: share(cost) };
}

export function weightedAverage(onHand: number, average: number, received: number, unitCost: number): number {
  const held = Math.max(onHand, 0);
  return held + received > 0 ? round((held * average + received * unitCost) / (held + received), 6) : unitCost;
}
