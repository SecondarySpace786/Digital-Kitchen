import { addDays } from "@/lib/finance/period";
import { roundMoney } from "@/lib/finance/money";
import { weekdayOf, WEEKDAYS } from "./sums";

export interface HourPoint { weekday: number; hour: number; value: number }
export const RUSHES = { Lunch: [12, 13, 14, 15], Dinner: [19, 20, 21, 22] } as const;

const parse = (clock: string | null | undefined) => {
  const match = clock?.trim().match(/^(\d{1,2}):(\d{2})$/);
  return match ? Number(match[1]) % 24 + Number(match[2]) / 60 : null;
};

/** Hours the restaurant is open. Closing after midnight wraps round to the early morning. */
export function openHours(opening?: string | null, closing?: string | null): Set<number> {
  const [open, close] = [parse(opening), parse(closing)];
  const all = Array.from({ length: 24 }, (_, h) => h);
  if (open === null || close === null || open === close) return new Set(all);
  return new Set(all.filter((h) => (close > open ? h + 1 > open && h < close : h + 1 > open || h < close)));
}

/** How many times each weekday occurs, so a period with five Mondays does not make Monday look busier. */
export function weekdayCounts(from: string, to: string) {
  const counts = Array<number>(7).fill(0);
  for (let day = from, i = 0; day <= to && i < 1100; day = addDays(day, 1), i++) counts[weekdayOf(day)]++;
  return counts;
}

/** Totals per weekday and hour, and the busiest and quietest times among hours the restaurant is open. */
export function buildHeatmap(points: readonly HourPoint[], range: { from: string; to: string }, open: Set<number>) {
  const totals = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const p of points) totals[p.weekday][p.hour] = roundMoney(totals[p.weekday][p.hour] + p.value);
  const counts = weekdayCounts(range.from, range.to);
  const averages = totals.map((row, day) => row.map((v) => (counts[day] ? roundMoney(v / counts[day]) : 0)));
  const sum = (cells: number[]) => roundMoney(cells.reduce((a, b) => a + b, 0));
  const total = sum(totals.flat());
  const days = averages.map((row, day) => ({ label: WEEKDAYS[day] as string, value: sum(row), seen: counts[day] > 0 })).filter((d) => d.seen);
  const allDays = counts.reduce((a, b) => a + b, 0);
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, value: allDays ? roundMoney(sum(totals.map((row) => row[h])) / allDays) : 0, open: open.has(h) }));
  // An hour outside opening times counts only if something happened in it.
  const working = hours.filter((h) => h.open || h.value > 0);
  const best = <T extends { value: number }>(list: T[], pick: "max" | "min") => (total && list.length ? list.reduce((a, b) => ((pick === "max" ? b.value > a.value : b.value < a.value) ? b : a)) : null);
  const rush = (list: readonly number[]) => (allDays ? roundMoney(sum(totals.flatMap((row) => list.map((h) => row[h]))) / allDays) : 0);
  const part = (weekdays: number[]) => {
    const n = weekdays.reduce((a, d) => a + counts[d], 0);
    return n ? roundMoney(sum(weekdays.flatMap((d) => totals[d])) / n) : null;
  };
  return {
    totals, averages, total, hours, counts,
    busiestDay: best(days, "max"), quietestDay: best(days, "min"), busiestHour: best(working, "max"), quietestHour: best(working.filter((h) => h.open), "min"),
    lunch: rush(RUSHES.Lunch), dinner: rush(RUSHES.Dinner), weekend: part([6, 0]), weekdays: part([1, 2, 3, 4, 5]),
  };
}
