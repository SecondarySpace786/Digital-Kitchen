export const total = (list: readonly number[]) => list.reduce((sum, n) => sum + n, 0);
export const mean = (list: readonly number[]) => (list.length ? total(list) / list.length : null);

/** The value below which the given share of the list lies. */
export function quantile(list: readonly number[], share: number) {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b);
  const at = (sorted.length - 1) * share;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.min(low + 1, sorted.length - 1)] - sorted[low]) * (at - low);
}
export const median = (list: readonly number[]) => quantile(list, 0.5);

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const weekdays = new Map<string, number>();
/** 0 is Sunday. Remembered, because a forecast asks for the same days hundreds of thousands of times. */
export function weekdayOf(isoDay: string) {
  let day = weekdays.get(isoDay);
  if (day === undefined) {
    if (weekdays.size > 5000) weekdays.clear();
    weekdays.set(isoDay, (day = new Date(`${isoDay}T00:00:00Z`).getUTCDay()));
  }
  return day;
}
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
