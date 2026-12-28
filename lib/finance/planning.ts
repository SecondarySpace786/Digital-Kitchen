import { percent, roundMoney, sumMoney } from "./money";

export function breakEven(input: { fixedCosts: number; variablePercent: number; orderValue: number; operatingDays: number; dailyOrders: number }) {
  const contribution = 1 - input.variablePercent / 100;
  if (contribution <= 0 || input.orderValue <= 0 || input.operatingDays <= 0) return null;
  const monthlySales = roundMoney(input.fixedCosts / contribution);
  const expectedSales = input.orderValue * input.dailyOrders * input.operatingDays;
  return {
    monthlySales,
    dailySales: roundMoney(monthlySales / input.operatingDays),
    dailyOrders: Math.ceil(monthlySales / input.operatingDays / input.orderValue),
    marginOfSafety: percent(expectedSales - monthlySales, expectedSales),
  };
}

export const MIN_FORECAST_DAYS = 14;

/** A plain daily average. Returns null rather than guessing from too little history. */
export function forecast(history: { revenue: number; expenses: number }[], cash: number, days: number) {
  if (history.filter((d) => d.revenue > 0).length < MIN_FORECAST_DAYS) return null;
  const average = (pick: (d: (typeof history)[number]) => number) => sumMoney(history.map(pick)) / history.length;
  const revenue = roundMoney(average((d) => d.revenue) * days);
  const expenses = roundMoney(average((d) => d.expenses) * days);
  return { days, revenue, expenses, profit: roundMoney(revenue - expenses), cash: roundMoney(cash + revenue - expenses) };
}

export type BudgetState = "OK" | "WATCH" | "HIGH" | "REACHED" | "OVER";

export function budgetUse(amount: number, spent: number, elapsedShare: number) {
  const used = percent(spent, amount) ?? 0;
  const state: BudgetState = spent > amount ? "OVER" : used >= 100 ? "REACHED" : used >= 85 ? "HIGH" : used >= 70 ? "WATCH" : "OK";
  return { spent, remaining: roundMoney(amount - spent), used, state, projected: roundMoney(elapsedShare > 0 ? spent / Math.min(1, elapsedShare) : 0) };
}

export const AGEING_BUCKETS = ["Not yet due", "1–30 days", "31–60 days", "61–90 days", "Over 90 days"] as const;

export function ageing(dueDate: Date | null, now = new Date()) {
  const days = dueDate ? Math.floor((now.getTime() - dueDate.getTime()) / 86_400_000) : 0;
  const index = days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4;
  return { days: Math.max(0, days), bucket: AGEING_BUCKETS[index] };
}

export function suggestedPrice(directCost: number, targetMarginPercent: number) {
  return targetMarginPercent >= 0 && targetMarginPercent < 100 ? roundMoney(directCost / (1 - targetMarginPercent / 100)) : null;
}
