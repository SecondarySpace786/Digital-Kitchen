import { percent, roundMoney, sumMoney } from "@/lib/finance/money";
import { addDays } from "@/lib/finance/period";
import { RULES, severityOf, unusuallyHigh, unusuallyLow, type Evidence, type Finding, type RuleKey, type RuleSettings } from "./alerts";
import { mean, weekdayOf } from "./sums";

export interface DayFacts { day: string; orders: number; net: number; gross: number; discount: number; refund: number; placed: number; cancelled: number; free: number; waste: number; counted: number; points: number }
export interface DrawerFact { id: string; day: string; cashier: string; expected: number; counted: number; reason: string | null }
export interface DuplicateFact { key: string; day: string; kind: "Expense" | "Payment"; label: string; amount: number; other: string }
export interface RiderFact { id: string; name: string; held: number; since: string }
export interface AlertFacts {
  today: string;
  /** Every calendar day without gaps, ending today. Days before the restaurant opened are left out. */
  days: DayFacts[];
  /** How many of the last days are checked, today included. */
  check: number;
  drawers: DrawerFact[];
  duplicates: DuplicateFact[];
  riders: RiderFact[];
  expenses: { now: number; before: number; from: string; to: string };
}

const HISTORY = 28;
const FEWEST_ORDERS = 5;

/** Looks for days and records that stand out. It says what was seen and what to look at, never who is to blame. */
export function detect(facts: AlertFacts, rules: RuleSettings): Finding[] {
  const found: Finding[] = [];
  const add = (rule: RuleKey, key: string, day: string, current: number, comparison: number | null, over: number, explanation: string, evidence: Evidence[]) =>
    found.push({ rule, key: `${rule}:${key}`, day, current: roundMoney(current), comparison: comparison === null ? null : roundMoney(comparison), severity: severityOf(over, rules[rule].limit), explanation, evidence });
  const on = (rule: RuleKey) => rules[rule].on;
  const list = (name: string, day: string, label: string): Evidence => ({ label, drill: { list: name, params: { day } } });

  facts.days.forEach((d, i) => {
    if (i < facts.days.length - facts.check) return;
    const past = facts.days.slice(Math.max(0, i - HISTORY), i);
    const sales = mean(past.map((p) => p.gross)) ?? 0;

    const spike = (rule: "REFUNDS" | "WASTAGE", value: number, history: number[], what: string, evidence: Evidence) => {
      if (!on(rule)) return;
      const result = unusuallyHigh(value, history, rules[rule].limit, Math.max(1, sales * 0.02));
      if (result?.high) add(rule, d.day, d.day, value, result.usual, result.above ?? rules[rule].limit, result.above === null ? `There was ${what} on this day, and none in the four weeks before.` : `${what.replace(/^./, (c) => c.toUpperCase())} on this day was ${Math.round(result.above)}% above the average day of the four weeks before.`, [evidence]);
    };
    spike("REFUNDS", d.refund, past.map((p) => p.refund), "money refunded", list("refunds", d.day, "Refunds of that day"));
    spike("WASTAGE", d.waste, past.map((p) => p.waste), "waste", list("wastage", d.day, "Waste records of that day"));

    const discountShare = percent(d.discount, d.gross);
    if (on("DISCOUNTS") && d.orders >= FEWEST_ORDERS && discountShare !== null && discountShare >= rules.DISCOUNTS.limit)
      add("DISCOUNTS", d.day, d.day, discountShare, percent(sumMoney(past.map((p) => p.discount)), sumMoney(past.map((p) => p.gross))), discountShare, `${Math.round(discountShare)}% of the day's gross sales was given as discounts.`, [{ ...list("orders", d.day, "Discounted orders of that day"), drill: { list: "orders", params: { day: d.day, discounted: "1" } } }]);

    if (on("FREE_ITEMS") && d.free >= rules.FREE_ITEMS.limit) add("FREE_ITEMS", d.day, d.day, d.free, past.length ? mean(past.map((p) => p.free)) : null, d.free, `${d.free} dishes were given for free on this day.`, [list("free", d.day, "Free dishes of that day")]);

    const cancelShare = percent(d.cancelled, d.placed);
    if (on("CANCELLATIONS") && d.placed >= FEWEST_ORDERS && d.cancelled >= 2 && cancelShare !== null && cancelShare >= rules.CANCELLATIONS.limit)
      add("CANCELLATIONS", d.day, d.day, cancelShare, percent(past.reduce((s, p) => s + p.cancelled, 0), past.reduce((s, p) => s + p.placed, 0)), cancelShare, `${d.cancelled} of ${d.placed} orders placed on this day were cancelled.`, [list("cancelled", d.day, "Cancelled orders of that day")]);

    if (on("STOCK") && d.counted >= rules.STOCK.limit) add("STOCK", d.day, d.day, d.counted, null, d.counted, "Stock was corrected on this day because the count did not match the records.", [list("corrections", d.day, "Stock corrections of that day")]);
    if (on("LOYALTY") && d.points >= rules.LOYALTY.limit) add("LOYALTY", d.day, d.day, d.points, past.length ? mean(past.map((p) => p.points)) : null, d.points, `${d.points.toLocaleString("en-US")} points were added by hand on this day.`, [list("points", d.day, "Points corrections of that day")]);

    // A day that is still running always looks low, so only finished days are compared.
    if (on("SALES_DROP") && d.day < facts.today) {
      const result = unusuallyLow(d.net, facts.days.slice(Math.max(0, i - 56), i).filter((p) => weekdayOf(p.day) === weekdayOf(d.day)).map((p) => p.net), rules.SALES_DROP.limit);
      if (result?.low) add("SALES_DROP", d.day, d.day, d.net, result.usual, result.below ?? 0, `Net sales were ${Math.round(result.below ?? 0)}% below the usual figure for this weekday.`, [list("orders", d.day, "Orders of that day")]);
    }
  });

  if (on("DRAWER")) for (const s of facts.drawers) {
    const difference = roundMoney(s.counted - s.expected);
    if (Math.abs(difference) >= rules.DRAWER.limit) add("DRAWER", s.id, s.day, s.counted, s.expected, Math.abs(difference), `The drawer had ${difference < 0 ? "less" : "more"} cash than expected.${s.reason ? ` Reason given: ${s.reason}` : " No reason was given."}`, [{ label: `Drawer of ${s.cashier}`, value: difference, unit: "MONEY" }]);
  }
  if (on("DUPLICATES")) for (const p of facts.duplicates) add("DUPLICATES", p.key, p.day, p.amount, p.amount, rules.DUPLICATES.limit, `Two ${p.kind.toLowerCase()} records have the same amount and details.`, [{ label: p.label, value: p.amount, unit: "MONEY" }, { label: p.other, value: p.amount, unit: "MONEY" }]);
  if (on("RIDER_CASH")) for (const r of facts.riders) if (r.held >= rules.RIDER_CASH.limit && r.since < facts.today) add("RIDER_CASH", `${r.id}:${r.since}`, r.since, r.held, rules.RIDER_CASH.limit, r.held, `Cash collected since ${r.since} has not been handed in.`, [{ label: r.name, value: r.held, unit: "MONEY" }]);

  const { now, before, from, to } = facts.expenses;
  const rise = percent(now - before, before);
  if (on("EXPENSES") && before > 0 && rise !== null && rise >= rules.EXPENSES.limit)
    add("EXPENSES", facts.today.slice(0, 7), facts.today, now, before, rise, `Approved expenses of the last 30 days are ${Math.round(rise)}% higher than in the 30 days before.`, [{ label: "Expenses of the last 30 days", drill: { list: "expenses", params: { from, to } } }]);
  return found;
}

export const titleOf = (f: Pick<Finding, "rule">) => RULES[f.rule].label;
export const expenseRanges = (today: string) => ({ now: { from: addDays(today, -29), to: today }, before: { from: addDays(today, -59), to: addDays(today, -30) } });
