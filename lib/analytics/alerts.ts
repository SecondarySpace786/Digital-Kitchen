import { percent, roundMoney } from "@/lib/finance/money";
import type { PermissionKey } from "@/lib/rbac";
import type { Drill, Unit } from "./sheet";
import { mean } from "./sums";

interface RuleSpec { label: string; about: string; unit: Unit; limit: number; limitUnit: string; advice: string; permission: PermissionKey }

/** What is watched. The limit of each rule can be changed or the rule switched off. */
export const RULES = {
  REFUNDS: { label: "Unusual refunds", about: "Refunds of a day against a usual day", unit: "MONEY", limit: 100, limitUnit: "% above usual", advice: "Open the refunds of that day and check the reason given for each one.", permission: "reports.view" },
  DISCOUNTS: { label: "High discounts", about: "Discounts of a day as a share of gross sales", unit: "PERCENT", limit: 20, limitUnit: "% of gross sales", advice: "Check which offers and manual discounts were used, and whether they were planned.", permission: "reports.view" },
  FREE_ITEMS: { label: "Many free dishes", about: "Free dishes in a day", unit: "NUMBER", limit: 5, limitUnit: "dishes a day", advice: "Compare the free dishes with the complaints and rewards they were given for.", permission: "reports.view" },
  CANCELLATIONS: { label: "Many cancelled orders", about: "Cancelled orders out of all orders of a day", unit: "PERCENT", limit: 15, limitUnit: "% of orders", advice: "Look at the time and the kind of the cancelled orders for a common cause.", permission: "reports.view" },
  DRAWER: { label: "Cash drawer difference", about: "Counted cash against expected cash", unit: "MONEY", limit: 500, limitUnit: "difference", advice: "Count again and compare the drawer's sales, refunds and payouts.", permission: "finance.view" },
  STOCK: { label: "Stock difference", about: "Counted stock against recorded stock, by value", unit: "MONEY", limit: 1000, limitUnit: "difference", advice: "Check recipes, unrecorded waste and deliveries. A difference has many ordinary causes.", permission: "inventory.costs" },
  WASTAGE: { label: "Unusual waste", about: "Waste of a day against a usual day", unit: "MONEY", limit: 100, limitUnit: "% above usual", advice: "Open the waste records and look at the ingredient and the reason.", permission: "inventory.costs" },
  EXPENSES: { label: "Expenses rising fast", about: "Expenses of 30 days against the 30 days before", unit: "MONEY", limit: 30, limitUnit: "% increase", advice: "Compare the expense accounts of the two periods to see which one grew.", permission: "finance.view" },
  SALES_DROP: { label: "Sudden drop in sales", about: "Sales of a day against the same weekday", unit: "MONEY", limit: 40, limitUnit: "% below usual", advice: "Check whether the restaurant was closed, dishes were sold out or orders were not entered.", permission: "reports.view" },
  DUPLICATES: { label: "Possible duplicate records", about: "Expenses or payments that look the same", unit: "NUMBER", limit: 1, limitUnit: "pairs", advice: "Open both records. If one was entered twice, reverse it. Two equal bills can also be correct.", permission: "finance.view" },
  LOYALTY: { label: "Large points corrections", about: "Points added by hand in a day", unit: "NUMBER", limit: 1000, limitUnit: "points a day", advice: "Check the reason written with each correction.", permission: "reports.view" },
  RIDER_CASH: { label: "Rider cash not handed in", about: "Cash held by a rider for longer than a day", unit: "MONEY", limit: 5000, limitUnit: "held", advice: "Ask the rider to settle, or check whether a settlement was not recorded.", permission: "delivery.settle" },
} as const satisfies Record<string, RuleSpec>;
export type RuleKey = keyof typeof RULES;
export const RULE_KEYS = Object.keys(RULES) as RuleKey[];
export type RuleSettings = Record<RuleKey, { on: boolean; limit: number }>;

/** A record behind an alert, or a list that opens the records. */
export interface Evidence { label: string; value?: number | null; unit?: Unit; drill?: Drill }
export interface Finding { rule: RuleKey; key: string; day: string; current: number; comparison: number | null; severity: "WARNING" | "SERIOUS"; explanation: string; evidence: Evidence[] }

/** Days needed before a day can be called unusual. */
export const ENOUGH_DAYS = 14;
export const SAME_WEEKDAYS = 3;

/** How far today is above the usual day, or null when there is too little history to know what is usual. */
export function unusuallyHigh(today: number, history: readonly number[], limitPercent: number, floor: number) {
  if (history.length < ENOUGH_DAYS) return null;
  const usual = roundMoney(mean(history)!);
  const high = today >= floor && today > usual * (1 + limitPercent / 100);
  return { usual, high, above: usual ? percent(today - usual, usual) : null };
}

export function unusuallyLow(today: number, sameWeekday: readonly number[], limitPercent: number) {
  const open = sameWeekday.filter((v) => v > 0);
  if (open.length < SAME_WEEKDAYS) return null;
  const usual = roundMoney(mean(open)!);
  return { usual, low: today < usual * (1 - limitPercent / 100), below: percent(usual - today, usual) };
}

/** Twice the limit is serious. */
export const severityOf = (value: number, limit: number): Finding["severity"] => (value >= limit * 2 ? "SERIOUS" : "WARNING");

export const ALERT_STATES = { OPEN: "New", ACKNOWLEDGED: "Seen", INVESTIGATING: "Being checked", RESOLVED: "Resolved", DISMISSED: "Dismissed" } as const;
export type AlertState = keyof typeof ALERT_STATES;
const NEXT: Record<AlertState, AlertState[]> = {
  OPEN: ["ACKNOWLEDGED", "INVESTIGATING", "RESOLVED", "DISMISSED"], ACKNOWLEDGED: ["INVESTIGATING", "RESOLVED", "DISMISSED"], INVESTIGATING: ["RESOLVED", "DISMISSED"], RESOLVED: ["INVESTIGATING"], DISMISSED: ["INVESTIGATING"],
};
export const nextStates = (state: string): AlertState[] => NEXT[state as AlertState] ?? [];
/** Closing an alert needs a reason, so that somebody can follow the decision later. */
export const needsNote = (state: AlertState) => state === "RESOLVED" || state === "DISMISSED";
