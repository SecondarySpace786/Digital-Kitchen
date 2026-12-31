import { percent, roundMoney } from "@/lib/finance/money";
import { addDays } from "@/lib/finance/period";
import { clamp, mean, median, quantile, total, weekdayOf } from "./sums";

/** One local day, in order and without gaps. A day without orders has the value zero. */
export interface DayValue { day: string; value: number }

export interface ForecastDay { day: string; value: number; low: number; high: number; closed: boolean }
export interface Accuracy { days: number; mae: number; wape: number }

/** Days of history needed before a forecast of that length is shown. */
export const NEEDED = { tomorrow: 21, week: 28, month: 56 } as const;
const WINDOW = 56;
const TEST_DAYS = 56;
const RECENCY = 0.85;

type Predict = (past: readonly DayValue[], day: string) => number;

/** One unusual day must not set the expectation for every later one. */
export function tame(list: readonly number[]) {
  if (list.length < 4) return [...list];
  const middle = median(list)!;
  const spread = Math.max(1.4826 * median(list.map((v) => Math.abs(v - middle)))! * 3, middle * 0.25);
  return list.map((v) => clamp(v, middle - spread, middle + spread));
}

const sameWeekday = (past: readonly DayValue[], day: string) => past.slice(-WINDOW).filter((p) => weekdayOf(p.day) === weekdayOf(day));

/** A weekday counts as closed when almost every recent one had no sales. */
export function usuallyClosed(past: readonly DayValue[], day: string) {
  const same = sameWeekday(past, day);
  return same.length >= 3 && same.filter((p) => p.value === 0).length / same.length >= 0.75;
}

function weekdayAverage(past: readonly DayValue[], day: string) {
  const values = tame(sameWeekday(past, day).filter((p) => p.value > 0).map((p) => p.value)).reverse();
  if (!values.length) return mean(past.slice(-WINDOW).filter((p) => p.value > 0).map((p) => p.value)) ?? 0;
  const weights = values.map((_, i) => RECENCY ** i);
  return total(values.map((v, i) => v * weights[i])) / total(weights);
}

/** The same weekday in recent weeks, newer weeks counting more, moved by how the last two weeks compare with them. */
export const byWeekday: Predict = (past, day) => {
  if (usuallyClosed(past, day)) return 0;
  const recent = past.slice(-14).filter((p) => p.value > 0);
  const older = past.slice(0, -14);
  const usual = recent.map((p) => weekdayAverage(older, p.day));
  // Each day is compared with its own weekday first, so a busy Saturday does not count as unusual.
  const ratios = tame(recent.map((p, i) => (usual[i] > 0 ? p.value / usual[i] : 1)));
  const level = older.length >= 14 && total(usual) > 0 ? clamp(total(ratios.map((r, i) => r * usual[i])) / total(usual), 0.7, 1.4) : 1;
  return weekdayAverage(past, day) * Math.sqrt(level);
};

/** The plain yardstick: whatever happened on that weekday last week. */
export const lastWeek: Predict = (past, day) => sameWeekday(past, day).at(-1)?.value ?? 0;

/** Pretends to stand `ahead` days before each past day and forecasts it from earlier days only. */
export function backtest(history: readonly DayValue[], predict: Predict, ahead: number, days = TEST_DAYS) {
  const tests = history.map((actual, i) => ({ actual, past: history.slice(0, i - ahead + 1) })).slice(-days).filter((t) => t.past.length >= NEEDED.tomorrow && t.actual.value > 0);
  return tests.map(({ actual, past }) => ({ day: actual.day, actual: actual.value, forecast: roundMoney(predict(past, actual.day)) }));
}

export function accuracyOf(tests: readonly { actual: number; forecast: number }[]): Accuracy | null {
  if (tests.length < 7) return null;
  const errors = tests.map((t) => Math.abs(t.actual - t.forecast));
  return { days: tests.length, mae: roundMoney(total(errors) / tests.length), wape: percent(total(errors), total(tests.map((t) => t.actual))) ?? 0 };
}

export const METHODS = {
  WEEKDAY: "The same weekday over the last eight weeks, recent weeks counting more",
  LAST_WEEK: "The same weekday last week",
} as const;
export type Method = keyof typeof METHODS;

export interface Forecast {
  enough: boolean;
  historyDays: number;
  needed: number;
  method: Method | null;
  days: ForecastDay[];
  tests: ReturnType<typeof backtest>;
  accuracy: { method: Accuracy | null; baseline: Accuracy | null };
  /** The share of tested days that fell inside the shown range. */
  rangeCovers: number | null;
}

/** `history` ends yesterday; the first forecast day is `from`. Days the owner excluded are left out of the learning, not set to zero. */
export function forecastDays(history: readonly DayValue[], from: string, count: number, excluded: ReadonlySet<string> = new Set()): Forecast {
  const start = history.findIndex((p) => p.value > 0);
  const usable = start < 0 ? [] : history.slice(start).filter((p) => !excluded.has(p.day));
  const needed = count > 7 ? NEEDED.month : count > 1 ? NEEDED.week : NEEDED.tomorrow;
  const empty = { historyDays: usable.length, needed, tests: [], accuracy: { method: null, baseline: null }, rangeCovers: null };
  if (usable.length < needed || usable.filter((p) => p.value > 0).length < needed / 2) return { enough: false, method: null, days: [], ...empty };

  // A forecast for a week is judged as one: standing seven days before.
  const ahead = count > 1 ? 7 : 1;
  const runs = { WEEKDAY: backtest(usable, byWeekday, ahead), LAST_WEEK: backtest(usable, lastWeek, ahead) };
  const accuracy = { method: accuracyOf(runs.WEEKDAY), baseline: accuracyOf(runs.LAST_WEEK) };
  const method: Method = accuracy.method && accuracy.baseline && accuracy.baseline.wape < accuracy.method.wape ? "LAST_WEEK" : "WEEKDAY";
  const tests = runs[method];
  const misses = tests.filter((t) => t.forecast > 0).map((t) => Math.abs(t.actual - t.forecast) / t.forecast);
  const spread = misses.length >= 7 ? quantile(misses, 0.8)! : null;
  const inside = spread === null ? null : percent(misses.filter((m) => m <= spread).length, misses.length);
  const predict = method === "WEEKDAY" ? byWeekday : lastWeek;
  const days = Array.from({ length: count }, (_, i) => {
    const day = addDays(from, i);
    const value = roundMoney(predict(usable, day));
    const room = value * (spread ?? 0);
    return { day, value, low: roundMoney(Math.max(0, value - room)), high: roundMoney(value + room), closed: usuallyClosed(usable, day) };
  });
  return { enough: true, historyDays: usable.length, needed, method, days, tests, accuracy, rangeCovers: inside };
}

export interface Need { ingredientId: string; name: string; unit: string; perDish: number; dish: string; portions: number }
export interface StockLevel { onHand: number; reserved: number; safety: number; incoming: number; expiring: number }

/** Adds up what the expected dishes need and compares it with what can be used. Buys and deducts nothing. */
export function preparationPlan(needs: readonly Need[], stock: ReadonlyMap<string, StockLevel>) {
  const round = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
  return [...Map.groupBy(needs, (n) => n.ingredientId)].map(([ingredientId, list]) => {
    const level = stock.get(ingredientId) ?? { onHand: 0, reserved: 0, safety: 0, incoming: 0, expiring: 0 };
    const required = round(total(list.map((n) => n.perDish * n.portions)));
    const usable = round(Math.max(0, level.onHand - level.reserved - level.safety));
    const shortage = round(Math.max(0, required - usable));
    return {
      ingredientId, name: list[0].name, unit: list[0].unit, required, ...level, usable, shortage, toOrder: round(Math.max(0, shortage - level.incoming)),
      dishes: list.map((n) => ({ dish: n.dish, portions: n.portions, amount: round(n.perDish * n.portions) })).sort((a, b) => b.amount - a.amount),
    };
  }).sort((a, b) => b.shortage / (b.required || 1) - a.shortage / (a.required || 1) || a.name.localeCompare(b.name));
}
