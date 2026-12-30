/**
 * Phase 08 — Rider Earnings, COD Collection & Settlement Reconciliation Engine
 *
 * Keeps restaurant COD cash collection strictly separate from rider earnings.
 */

export type RiderPayModel =
  | "FIXED_PER_DELIVERY"
  | "DISTANCE"
  | "PERCENT"
  | "MONTHLY"
  | "HYBRID";

export interface RiderPayConfig {
  model: RiderPayModel;
  fixedPerDelivery: number;
  perKmRate: number;
  orderPercent: number;
  baseSalaryShare: number;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function calculateDeliveryEarning(
  config: RiderPayConfig,
  order: { subtotal: number; distanceKm: number }
): number {
  const dist = Math.max(0, order.distanceKm);
  const sub = Math.max(0, order.subtotal);
  switch (config.model) {
    case "FIXED_PER_DELIVERY":
      return round2(Math.max(0, config.fixedPerDelivery));
    case "DISTANCE":
      return round2(dist * Math.max(0, config.perKmRate));
    case "PERCENT":
      return round2((sub * Math.max(0, config.orderPercent)) / 100);
    case "HYBRID":
      return round2(Math.max(0, config.fixedPerDelivery) + dist * Math.max(0, config.perKmRate));
    case "MONTHLY":
      return 0;
  }
}

export function calculateCodChange(params: {
  totalPayable: number;
  previouslyPaid?: number;
  cashReceived: number;
}): { remainingDue: number; changeToReturn: number; netCollected: number; shortfall: number } {
  const remainingDue = round2(Math.max(0, params.totalPayable - Math.max(0, params.previouslyPaid ?? 0)));
  const received = round2(Math.max(0, params.cashReceived));
  const changeToReturn = round2(Math.max(0, received - remainingDue));
  const netCollected = round2(Math.min(received, remainingDue));
  const shortfall = round2(Math.max(0, remainingDue - received));
  return { remainingDue, changeToReturn, netCollected, shortfall };
}

export interface SettlementSummary {
  completedDeliveries: number;
  totalCodCollected: number;
  cashAlreadySubmitted: number;
  outstandingCodCash: number;
  totalDeliveryEarnings: number;
  totalTips: number;
  totalBonuses: number;
  totalDeductions: number;
  netPayableToRider: number;
}

export function calculateRiderSettlement(params: {
  completedDeliveries: number;
  totalCodCollected: number;
  cashAlreadySubmitted: number;
  totalDeliveryEarnings: number;
  totalTips?: number;
  totalBonuses?: number;
  totalDeductions?: number;
}): SettlementSummary {
  const cod = round2(Math.max(0, params.totalCodCollected));
  const submitted = round2(Math.max(0, params.cashAlreadySubmitted));
  const earnings = round2(Math.max(0, params.totalDeliveryEarnings));
  const tips = round2(Math.max(0, params.totalTips ?? 0));
  const bonuses = round2(Math.max(0, params.totalBonuses ?? 0));
  const deductions = round2(Math.max(0, params.totalDeductions ?? 0));

  return {
    completedDeliveries: Math.max(0, Math.floor(params.completedDeliveries)),
    totalCodCollected: cod,
    cashAlreadySubmitted: submitted,
    outstandingCodCash: round2(Math.max(0, cod - submitted)),
    totalDeliveryEarnings: earnings,
    totalTips: tips,
    totalBonuses: bonuses,
    totalDeductions: deductions,
    netPayableToRider: round2(Math.max(0, earnings + tips + bonuses - deductions)),
  };
}
