import { roundMoney } from "@/lib/finance/money";
import { addDays } from "@/lib/finance/period";

export type Grain = "day" | "week" | "month" | "quarter" | "year";
export const GRAINS: Record<Grain, string> = { day: "Daily", week: "Weekly", month: "Monthly", quarter: "Quarterly", year: "Yearly" };

export function bucketOf(day: string, grain: Grain) {
  if (grain === "week") return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  if (grain === "month") return day.slice(0, 7);
  if (grain === "quarter") return `${day.slice(0, 4)} Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;
  if (grain === "year") return day.slice(0, 4);
  return day;
}

/** Fine enough to show a pattern, coarse enough to read. */
export const grainFor = (days: number): Grain => (days <= 45 ? "day" : days <= 200 ? "week" : days <= 1100 ? "month" : "year");

export function daysBetween(from: string, to: string) {
  const days: string[] = [];
  for (let day = from; day <= to && days.length < 1200; day = addDays(day, 1)) days.push(day);
  return days;
}

/** Sums rows into time buckets. Buckets without anything stay in the list as zero. */
export function timeline<T extends { day: string }, K extends string>(rows: readonly T[], range: { from: string; to: string }, grain: Grain, pick: Record<K, (row: T) => number>) {
  const keys = Object.keys(pick) as K[];
  const empty = () => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  const buckets = new Map<string, Record<K, number>>();
  for (const day of daysBetween(range.from, range.to)) buckets.set(bucketOf(day, grain), empty());
  for (const row of rows) {
    const at = bucketOf(row.day, grain);
    const bucket = buckets.get(at) ?? empty();
    for (const k of keys) bucket[k] += pick[k](row);
    buckets.set(at, bucket);
  }
  return [...buckets].map(([at, values]) => ({ at, ...(Object.fromEntries(keys.map((k) => [k, roundMoney(values[k])])) as Record<K, number>) }));
}
