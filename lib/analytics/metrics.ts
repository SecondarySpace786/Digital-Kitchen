/**
 * Phase 09 — Centralized, Decimal-Safe Analytics Metrics & Financial Simulators
 *
 * All functions are pure and deterministic. Never uses unreliable float chaining;
 * rounds to 2 decimals via integer-safe epsilon rounding.
 */

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface PeriodComparison {
  current: number;
  previous: number;
  difference: number;
  percentChange: number | null;
  trend: "UP" | "DOWN" | "FLAT";
}

export function comparePeriods(current: number, previous: number): PeriodComparison {
  const cur = round2(current);
  const prev = round2(previous);
  const diff = round2(cur - prev);
  const percentChange = prev === 0 ? null : round2((diff / Math.abs(prev)) * 100);
  const trend = diff > 0 ? "UP" : diff < 0 ? "DOWN" : "FLAT";
  return { current: cur, previous: prev, difference: diff, percentChange, trend };
}

export interface SalesSummaryInput {
  grossSales: number;
  discounts: number;
  refunds: number;
  orderCount: number;
  cogs?: number;
  operatingExpenses?: number;
}

export interface SalesSummaryMetrics {
  grossSales: number;
  discounts: number;
  refunds: number;
  netSales: number;
  orderCount: number;
  averageOrderValue: number;
  costDataComplete: boolean;
  cogs: number | null;
  grossProfit: number | null;
  grossProfitMargin: number | null;
  operatingExpenses: number | null;
  operatingProfit: number | null;
  foodCostPercent: number | null;
}

export function calculateSalesAndProfit(input: SalesSummaryInput): SalesSummaryMetrics {
  const grossSales = round2(Math.max(0, input.grossSales));
  const discounts = round2(Math.max(0, input.discounts));
  const refunds = round2(Math.max(0, input.refunds));
  const netSales = round2(Math.max(0, grossSales - discounts - refunds));
  const orderCount = Math.max(0, Math.floor(input.orderCount));
  const averageOrderValue = orderCount > 0 ? round2(netSales / orderCount) : 0;

  const hasCogs = typeof input.cogs === "number" && Number.isFinite(input.cogs);
  const hasOpex = typeof input.operatingExpenses === "number" && Number.isFinite(input.operatingExpenses);

  const cogs = hasCogs ? round2(Math.max(0, input.cogs!)) : null;
  const grossProfit = hasCogs ? round2(netSales - cogs!) : null;
  const grossProfitMargin =
    hasCogs && netSales > 0 ? round2((grossProfit! / netSales) * 100) : null;
  const operatingExpenses = hasOpex ? round2(Math.max(0, input.operatingExpenses!)) : null;
  const operatingProfit =
    hasCogs && hasOpex ? round2(grossProfit! - operatingExpenses!) : null;
  const foodCostPercent =
    hasCogs && netSales > 0 ? round2((cogs! / netSales) * 100) : null;

  return {
    grossSales,
    discounts,
    refunds,
    netSales,
    orderCount,
    averageOrderValue,
    costDataComplete: hasCogs && hasOpex,
    cogs,
    grossProfit,
    grossProfitMargin,
    operatingExpenses,
    operatingProfit,
    foodCostPercent,
  };
}

export interface BreakEvenInput {
  monthlyFixedCosts: number;
  averageSellingPrice: number;
  averageVariableCost: number;
  targetProfit?: number;
  daysInPeriod?: number;
}

export interface BreakEvenResult {
  valid: boolean;
  reason?: string;
  contributionPerUnit: number;
  contributionMarginRatio: number;
  breakEvenUnits: number | null;
  breakEvenRevenue: number | null;
  requiredDailySales: number | null;
  targetProfitUnits: number | null;
  targetProfitRevenue: number | null;
}

export function calculateBreakEven(input: BreakEvenInput): BreakEvenResult {
  const fixed = Math.max(0, input.monthlyFixedCosts);
  const price = Math.max(0, input.averageSellingPrice);
  const variable = Math.max(0, input.averageVariableCost);
  const days = Math.max(1, input.daysInPeriod ?? 30);
  const contributionPerUnit = round2(price - variable);
  const contributionMarginRatio = price > 0 ? round2((contributionPerUnit / price) * 100) : 0;

  if (price <= 0 || contributionPerUnit <= 0) {
    return {
      valid: false,
      reason: "Contribution per unit is zero or negative — break-even cannot be reached without raising price or lowering variable cost.",
      contributionPerUnit,
      contributionMarginRatio,
      breakEvenUnits: null,
      breakEvenRevenue: null,
      requiredDailySales: null,
      targetProfitUnits: null,
      targetProfitRevenue: null,
    };
  }

  const breakEvenUnits = Math.ceil(fixed / contributionPerUnit);
  const breakEvenRevenue = round2(breakEvenUnits * price);
  const requiredDailySales = round2(breakEvenRevenue / days);

  const target = Math.max(0, input.targetProfit ?? 0);
  const targetProfitUnits = target > 0 ? Math.ceil((fixed + target) / contributionPerUnit) : null;
  const targetProfitRevenue =
    targetProfitUnits !== null ? round2(targetProfitUnits * price) : null;

  return {
    valid: true,
    contributionPerUnit,
    contributionMarginRatio,
    breakEvenUnits,
    breakEvenRevenue,
    requiredDailySales,
    targetProfitUnits,
    targetProfitRevenue,
  };
}

export interface PriceSimulationInput {
  currentPrice: number;
  proposedPrice: number;
  currentUnitCost: number;
  proposedUnitCost?: number;
  packagingCost?: number;
  discountPercent?: number;
  expectedQuantity: number;
  demandChangePercent?: number;
}

export interface PriceSimulationResult {
  currentContribution: number;
  proposedContribution: number;
  currentMarginPercent: number;
  proposedMarginPercent: number;
  currentTotalContribution: number;
  proposedTotalContribution: number;
  totalDifference: number;
  proposedQuantity: number;
  breakEvenQuantityForSameProfit: number | null;
}

export function simulateDishPrice(input: PriceSimulationInput): PriceSimulationResult {
  const pkg = Math.max(0, input.packagingCost ?? 0);
  const discPct = Math.min(100, Math.max(0, input.discountPercent ?? 0));

  const curCost = Math.max(0, input.currentUnitCost) + pkg;
  const propCost = Math.max(0, input.proposedUnitCost ?? input.currentUnitCost) + pkg;

  const curNetPrice = Math.max(0, input.currentPrice);
  const propNetPrice = Math.max(0, input.proposedPrice * (1 - discPct / 100));

  const currentContribution = round2(curNetPrice - curCost);
  const proposedContribution = round2(propNetPrice - propCost);
  const currentMarginPercent = curNetPrice > 0 ? round2((currentContribution / curNetPrice) * 100) : 0;
  const proposedMarginPercent = propNetPrice > 0 ? round2((proposedContribution / propNetPrice) * 100) : 0;

  const baseQty = Math.max(0, Math.floor(input.expectedQuantity));
  const proposedQuantity = Math.max(
    0,
    Math.round(baseQty * (1 + (input.demandChangePercent ?? 0) / 100))
  );

  const currentTotalContribution = round2(currentContribution * baseQty);
  const proposedTotalContribution = round2(proposedContribution * proposedQuantity);
  const totalDifference = round2(proposedTotalContribution - currentTotalContribution);

  const breakEvenQuantityForSameProfit =
    proposedContribution > 0 && currentTotalContribution > 0
      ? Math.ceil(currentTotalContribution / proposedContribution)
      : null;

  return {
    currentContribution,
    proposedContribution,
    currentMarginPercent,
    proposedMarginPercent,
    currentTotalContribution,
    proposedTotalContribution,
    totalDifference,
    proposedQuantity,
    breakEvenQuantityForSameProfit,
  };
}

export function calculateIngredientCostImpact(params: {
  previousUnitCostPerKg: number;
  currentUnitCostPerKg: number;
  gramsPerServing: number;
  monthlyServings: number;
}): {
  costChangePercent: number;
  previousPerServing: number;
  currentPerServing: number;
  deltaPerServing: number;
  estimatedMonthlyImpact: number;
} {
  const prevPerG = Math.max(0, params.previousUnitCostPerKg) / 1000;
  const curPerG = Math.max(0, params.currentUnitCostPerKg) / 1000;
  const grams = Math.max(0, params.gramsPerServing);
  const qty = Math.max(0, params.monthlyServings);

  const previousPerServing = round2(prevPerG * grams);
  const currentPerServing = round2(curPerG * grams);
  const deltaPerServing = round2(currentPerServing - previousPerServing);
  const costChangePercent =
    params.previousUnitCostPerKg > 0
      ? round2(
          ((params.currentUnitCostPerKg - params.previousUnitCostPerKg) /
            params.previousUnitCostPerKg) *
            100
        )
      : 0;

  return {
    costChangePercent,
    previousPerServing,
    currentPerServing,
    deltaPerServing,
    estimatedMonthlyImpact: round2(deltaPerServing * qty),
  };
}

/**
 * Protects CSV exports from spreadsheet formula injection (CWE-1236).
 */
export function sanitizeCsvCell(value: unknown): string {
  const s = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}
