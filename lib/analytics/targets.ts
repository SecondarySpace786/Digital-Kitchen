import { percent, roundMoney } from "@/lib/finance/money";
import { addDays } from "@/lib/finance/period";
import type { PermissionKey } from "@/lib/rbac";

type Unit = "MONEY" | "NUMBER" | "PERCENT" | "MINUTES" | "RATING";
interface TargetMetric { label: string; unit: Unit; /** Adds up over the days, or is judged as it stands. */ adds: boolean; lowerIsBetter?: boolean; permission: PermissionKey }

export const TARGET_METRICS = {
  NET_SALES: { label: "Net sales", unit: "MONEY", adds: true, permission: "reports.view" },
  OPERATING_PROFIT: { label: "Operating profit", unit: "MONEY", adds: true, permission: "finance.view" },
  ORDERS: { label: "Completed orders", unit: "NUMBER", adds: true, permission: "reports.view" },
  AVERAGE_ORDER: { label: "Average order value", unit: "MONEY", adds: false, permission: "reports.view" },
  RETENTION: { label: "Returning customers", unit: "PERCENT", adds: false, permission: "reports.view" },
  FOOD_COST: { label: "Food cost", unit: "PERCENT", adds: false, lowerIsBetter: true, permission: "finance.view" },
  WASTAGE: { label: "Food wastage", unit: "MONEY", adds: true, lowerIsBetter: true, permission: "inventory.costs" },
  PREPARATION: { label: "Preparation time", unit: "MINUTES", adds: false, lowerIsBetter: true, permission: "reports.view" },
  DELIVERY_ON_TIME: { label: "Deliveries on time", unit: "PERCENT", adds: false, permission: "reports.view" },
  SATISFACTION: { label: "Guest rating", unit: "RATING", adds: false, permission: "reports.view" },
} as const satisfies Record<string, TargetMetric>;
export type TargetMetricKey = keyof typeof TARGET_METRICS;
export const TARGET_KEYS = Object.keys(TARGET_METRICS) as TargetMetricKey[];

export const TARGET_STATES = { NOT_STARTED: "Not started", NO_DATA: "No figures yet", ON_TRACK: "On track", BEHIND: "Behind", REACHED: "Reached", MISSED: "Missed", OVER: "Over the limit" } as const;
export type TargetState = keyof typeof TARGET_STATES;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

/** Where a goal stands today. A lower-is-better goal is a limit: using it up is not success. */
export function judgeTarget(target: { metric: TargetMetricKey; value: number; startDay: string; endDay: string }, actual: number | null, today: string) {
  const { adds, lowerIsBetter }: TargetMetric = TARGET_METRICS[target.metric];
  const days = daysBetween(target.startDay, target.endDay);
  const passed = Math.min(days, Math.max(0, daysBetween(target.startDay, today)));
  const over = today > target.endDay;
  const base = { days, daysLeft: over ? 0 : days - passed + (passed ? 1 : 0), progress: null as number | null, remaining: null as number | null, perDay: null as number | null };
  if (today < target.startDay) return { ...base, state: "NOT_STARTED" as TargetState };
  if (actual === null) return { ...base, state: "NO_DATA" as TargetState };

  const progress = percent(Math.max(0, actual), target.value);
  const remaining = roundMoney(target.value - actual);
  if (lowerIsBetter) {
    const state: TargetState = actual > target.value ? (over || adds ? "OVER" : "BEHIND") : over ? "REACHED" : adds && actual > (target.value * passed) / days ? "BEHIND" : "ON_TRACK";
    return { ...base, progress, remaining, state };
  }
  const reached = actual >= target.value;
  const state: TargetState = reached ? "REACHED" : over ? "MISSED" : adds ? (actual >= (target.value * (passed - 0.5)) / days ? "ON_TRACK" : "BEHIND") : "BEHIND";
  return { ...base, progress, remaining: Math.max(0, remaining), perDay: adds && !reached && base.daysLeft ? roundMoney(remaining / base.daysLeft) : null, state };
}

export const monthOf = (day: string) => {
  const first = `${day.slice(0, 7)}-01`;
  const next = addDays(first, 32).slice(0, 7);
  return { startDay: first, endDay: addDays(`${next}-01`, -1) };
};
