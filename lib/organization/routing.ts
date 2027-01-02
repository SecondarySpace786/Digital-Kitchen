import type { Hours } from "@/lib/delivery/settings";

export const ROUTE_BY = { TIME: "Fastest delivery", DISTANCE: "Nearest branch", FEE: "Lowest delivery charge" } as const;
export type RouteBy = keyof typeof ROUTE_BY;

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const dayOf = (text: string) => DAYS.indexOf(text.trim().slice(0, 3).toLowerCase());

/** Reads "Mon - Sun" and "Mon, Tue, Fri". Anything else means every day. */
export function daysOpen(text: string | null | undefined): number[] {
  const all = [0, 1, 2, 3, 4, 5, 6];
  const days = (text ?? "").split(/,|&/).flatMap((part) => {
    const [from, to] = part.split(/\s*[-–]\s*/).map(dayOf);
    if (from < 0) return [];
    if (to === undefined || to < 0) return [from];
    return all.slice(0, ((to - from + 7) % 7) + 1).map((n) => (from + n) % 7);
  });
  return days.length ? [...new Set(days)] : all;
}

export function branchHours(row: { openingTime: string | null; closingTime: string | null; openingDays: string | null }): Hours | null {
  return row.openingTime && row.closingTime && row.openingTime !== row.closingTime ? { days: daysOpen(row.openingDays), from: row.openingTime, to: row.closingTime } : null;
}

/** Minutes the kitchen needs for each order that is already waiting. */
const PER_WAITING = 2;
/** Extra time while every rider of the branch is out. */
const NO_RIDER = 15;

export const waitMinutes = (minutes: number, load: { waiting: number; riders: number; freeRiders: number }, delivery: boolean) =>
  Math.round(minutes + load.waiting * PER_WAITING + (delivery && load.riders > 0 && load.freeRiders === 0 ? NO_RIDER : 0));

export interface Option { id: string; ok: boolean; km: number | null; minutes: number; fee: number }

/** The branch to suggest. The customer always chooses. Equal branches are told apart by distance and then by their id, so the answer is stable. */
export function recommend(options: Option[], by: RouteBy): string | null {
  const far = (o: Option) => o.km ?? Infinity;
  const first = { TIME: (o: Option) => o.minutes, DISTANCE: far, FEE: (o: Option) => o.fee }[by];
  const order = (a: number, b: number) => (a === b ? 0 : a - b);
  return options.filter((o) => o.ok).sort((a, b) => order(first(a), first(b)) || order(far(a), far(b)) || order(a.minutes, b.minutes) || (a.id < b.id ? -1 : 1))[0]?.id ?? null;
}
