/**
 * Phase 09 — Transparent Business Health Score, Targets & Non-Accusatory Anomaly Detection
 */

import { round2 } from "@/lib/analytics/metrics";

export interface HealthDimensionInput {
  key: string;
  label: string;
  weight: number;
  /** Score from 0..100, or null when insufficient data / module disabled. */
  score: number | null;
  detail: string;
}

export interface BusinessHealthResult {
  overallScore: number | null;
  provisional: boolean;
  dataCoveragePercent: number;
  dimensions: Array<HealthDimensionInput & { effectiveWeight: number }>;
  strongest: string[];
  needsAttention: string[];
}

export function calculateBusinessHealth(
  inputs: readonly HealthDimensionInput[]
): BusinessHealthResult {
  const totalConfiguredWeight = inputs.reduce((s, d) => s + Math.max(0, d.weight), 0);
  const available = inputs.filter((d) => d.score !== null && Number.isFinite(d.score));
  const activeWeight = available.reduce((s, d) => s + Math.max(0, d.weight), 0);

  if (activeWeight <= 0) {
    return {
      overallScore: null,
      provisional: true,
      dataCoveragePercent: 0,
      dimensions: inputs.map((d) => ({ ...d, effectiveWeight: 0 })),
      strongest: [],
      needsAttention: [],
    };
  }

  const dimensions = inputs.map((d) => ({
    ...d,
    score: d.score !== null ? Math.min(100, Math.max(0, round2(d.score))) : null,
    effectiveWeight:
      d.score !== null ? round2((Math.max(0, d.weight) / activeWeight) * 100) : 0,
  }));

  const overallScore = round2(
    dimensions.reduce(
      (s, d) => s + (d.score !== null ? (d.score * d.effectiveWeight) / 100 : 0),
      0
    )
  );
  const dataCoveragePercent =
    totalConfiguredWeight > 0 ? round2((activeWeight / totalConfiguredWeight) * 100) : 0;

  const ranked = dimensions
    .filter((d): d is typeof d & { score: number } => d.score !== null)
    .sort((a, b) => b.score - a.score);

  return {
    overallScore,
    provisional: dataCoveragePercent < 100,
    dataCoveragePercent,
    dimensions,
    strongest: ranked.filter((d) => d.score >= 75).map((d) => d.label),
    needsAttention: ranked.filter((d) => d.score < 60).map((d) => d.label),
  };
}

export type TargetDirection = "HIGHER_IS_BETTER" | "LOWER_IS_BETTER";
export type TargetStatus = "ON_TRACK" | "BEHIND" | "AT_RISK" | "ACHIEVED" | "EXCEEDED";

export interface BusinessTarget {
  id: string;
  name: string;
  metric: "NET_SALES" | "ORDER_COUNT" | "AOV" | "FOOD_COST_PERCENT";
  targetValue: number;
  direction: TargetDirection;
  startDate: string;
  endDate: string;
}

export function evaluateTarget(
  target: BusinessTarget,
  actualValue: number,
  remainingDays = 0
): {
  actualValue: number;
  progressPercent: number;
  remainingAmount: number;
  requiredDailyAverage: number | null;
  status: TargetStatus;
} {
  const goal = Math.max(0.01, target.targetValue);
  const actual = round2(Math.max(0, actualValue));

  if (target.direction === "LOWER_IS_BETTER") {
    const status: TargetStatus =
      actual <= goal ? "ACHIEVED" : actual <= goal * 1.1 ? "BEHIND" : "AT_RISK";
    return {
      actualValue: actual,
      progressPercent: actual === 0 ? 100 : Math.min(100, round2((goal / actual) * 100)),
      remainingAmount: round2(Math.max(0, actual - goal)),
      requiredDailyAverage: null,
      status,
    };
  }

  const progressPercent = round2((actual / goal) * 100);
  const remainingAmount = round2(Math.max(0, goal - actual));
  const requiredDailyAverage =
    remainingDays > 0 && remainingAmount > 0
      ? round2(remainingAmount / remainingDays)
      : null;

  let status: TargetStatus = "ON_TRACK";
  if (progressPercent > 100) status = "EXCEEDED";
  else if (progressPercent >= 100) status = "ACHIEVED";
  else if (progressPercent >= 70) status = "ON_TRACK";
  else if (progressPercent >= 40) status = "BEHIND";
  else status = "AT_RISK";

  return {
    actualValue: actual,
    progressPercent: Math.min(200, progressPercent),
    remainingAmount,
    requiredDailyAverage,
    status,
  };
}

export interface AnomalyAlert {
  id: string;
  title: string;
  severity: "INFO" | "WARNING" | "CRITICAL";
  currentValue: number;
  expectedValue: number;
  explanation: string;
  suggestedAction: string;
}

export function detectOperationalAnomalies(input: {
  refundRatePercent: number;
  discountRatePercent: number;
  cancellationRatePercent: number;
  salesChangePercent: number | null;
  pendingComplaints: number;
  thresholds?: {
    maxRefundRate?: number;
    maxDiscountRate?: number;
    maxCancellationRate?: number;
    minSalesChange?: number;
  };
}): AnomalyAlert[] {
  const alerts: AnomalyAlert[] = [];
  const t = {
    maxRefundRate: input.thresholds?.maxRefundRate ?? 5,
    maxDiscountRate: input.thresholds?.maxDiscountRate ?? 20,
    maxCancellationRate: input.thresholds?.maxCancellationRate ?? 10,
    minSalesChange: input.thresholds?.minSalesChange ?? -20,
  };

  if (input.refundRatePercent > t.maxRefundRate) {
    alerts.push({
      id: "anom_refund_rate",
      title: "Elevated Refund Activity",
      severity: input.refundRatePercent > t.maxRefundRate * 2 ? "CRITICAL" : "WARNING",
      currentValue: round2(input.refundRatePercent),
      expectedValue: t.maxRefundRate,
      explanation: `Refund rate (${round2(input.refundRatePercent)}%) is above your configured ${t.maxRefundRate}% review threshold.`,
      suggestedAction: "Review refunded orders and linked complaint reasons for investigation.",
    });
  }

  if (input.discountRatePercent > t.maxDiscountRate) {
    alerts.push({
      id: "anom_discount_rate",
      title: "High Discount Share",
      severity: "WARNING",
      currentValue: round2(input.discountRatePercent),
      expectedValue: t.maxDiscountRate,
      explanation: `Discounts represent ${round2(input.discountRatePercent)}% of gross sales (threshold: ${t.maxDiscountRate}%).`,
      suggestedAction: "Check active promotions, coupons, and manual discount approvals.",
    });
  }

  if (input.cancellationRatePercent > t.maxCancellationRate) {
    alerts.push({
      id: "anom_cancel_rate",
      title: "Order Cancellations Above Threshold",
      severity: "WARNING",
      currentValue: round2(input.cancellationRatePercent),
      expectedValue: t.maxCancellationRate,
      explanation: `${round2(input.cancellationRatePercent)}% of orders were cancelled in this period.`,
      suggestedAction: "Inspect stockouts, prep delays, or peak-hour kitchen bottlenecks.",
    });
  }

  if (input.salesChangePercent !== null && input.salesChangePercent <= t.minSalesChange) {
    alerts.push({
      id: "anom_sales_drop",
      title: "Significant Sales Decline",
      severity: "WARNING",
      currentValue: round2(input.salesChangePercent),
      expectedValue: t.minSalesChange,
      explanation: `Net sales decreased by ${Math.abs(round2(input.salesChangePercent))}% compared with the previous equivalent period.`,
      suggestedAction: "Compare operating hours, delivery availability, and weekday rush traffic.",
    });
  }

  if (input.pendingComplaints >= 5) {
    alerts.push({
      id: "anom_complaints",
      title: "Open Complaint Backlog",
      severity: input.pendingComplaints >= 10 ? "CRITICAL" : "INFO",
      currentValue: input.pendingComplaints,
      expectedValue: 5,
      explanation: `${input.pendingComplaints} open complaints are awaiting resolution or follow-up.`,
      suggestedAction: "Open Customers & CRM → Complaints to prioritize overdue cases.",
    });
  }

  return alerts;
}
