/** Reporting periods follow the restaurant's own calendar, not the server's. */
export const PERIODS = [
  "today", "yesterday", "last_7_days", "last_30_days", "this_week", "last_week", "this_month", "last_month",
  "last_3_months", "last_6_months", "this_year", "last_year", "custom",
] as const;
export type PeriodKey = (typeof PERIODS)[number];

const DAY = 86_400_000;

function offsetMs(at: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(at).map((p) => [p.type, Number(p.value)]),
  );
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant a local calendar day begins. */
export function startOfDay(isoDay: string, timeZone: string) {
  const utc = new Date(`${isoDay}T00:00:00Z`);
  return new Date(utc.getTime() - offsetMs(utc, timeZone));
}

export const localDay = (at: Date, timeZone: string) => new Date(at.getTime() + offsetMs(at, timeZone)).toISOString().slice(0, 10);
export const addDays = (isoDay: string, days: number) => new Date(Date.parse(`${isoDay}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

const monthStart = (isoDay: string, back = 0) => {
  const date = new Date(`${isoDay.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - back);
  return date.toISOString().slice(0, 10);
};

export interface Period {
  key: PeriodKey;
  /** First and last local day, both included. */
  from: string;
  to: string;
  start: Date;
  /** Exclusive. */
  end: Date;
  previous: { start: Date; end: Date };
}

export function resolvePeriod(key: PeriodKey, timeZone: string, custom: { from?: string; to?: string } = {}, now = new Date()): Period {
  const today = localDay(now, timeZone);
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const year = Number(today.slice(0, 4));
  const ranges: Record<PeriodKey, [string, string]> = {
    today: [today, today],
    yesterday: [addDays(today, -1), addDays(today, -1)],
    last_7_days: [addDays(today, -6), today],
    last_30_days: [addDays(today, -29), today],
    this_week: [monday, today],
    last_week: [addDays(monday, -7), addDays(monday, -1)],
    this_month: [monthStart(today), today],
    last_month: [monthStart(today, 1), addDays(monthStart(today), -1)],
    last_3_months: [monthStart(today, 2), today],
    last_6_months: [monthStart(today, 5), today],
    this_year: [`${year}-01-01`, today],
    last_year: [`${year - 1}-01-01`, `${year - 1}-12-31`],
    custom: [custom.from || monthStart(today), custom.to || today],
  };
  const [from, to] = ranges[key];
  const start = startOfDay(from, timeZone);
  const end = startOfDay(addDays(to, 1), timeZone);
  return { key, from, to, start, end, previous: { start: new Date(2 * start.getTime() - end.getTime()), end: start } };
}
