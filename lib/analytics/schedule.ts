import { addDays, localDay, startOfDay } from "@/lib/finance/period";
import { weekdayOf } from "./sums";

export const FREQUENCIES = { DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month" } as const;
export type Frequency = keyof typeof FREQUENCIES;
export const REPORT_CHANNELS = { EMAIL: "Email with PDF", WHATSAPP: "WhatsApp", IN_APP: "Notification in the app" } as const;
export type ReportChannel = keyof typeof REPORT_CHANNELS;

export interface Timing { frequency: Frequency; /** 0 to 23, on the restaurant's clock. */ hour: number; /** 0 is Sunday. */ weekday: number; /** 1 to 31. A shorter month uses its last day. */ monthDay: number }

const lastDayOf = (month: string) => { const [y, m] = month.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

function due({ frequency, weekday, monthDay }: Timing, day: string) {
  if (frequency === "DAILY") return true;
  if (frequency === "WEEKLY") return weekdayOf(day) === weekday;
  return Number(day.slice(8)) === Math.min(monthDay, lastDayOf(day.slice(0, 7)));
}

/** The next time the report is due after this moment. */
export function nextRun(timing: Timing, after: Date, timeZone: string): Date {
  for (let day = localDay(after, timeZone), i = 0; i < 40; day = addDays(day, 1), i++) {
    const at = new Date(startOfDay(day, timeZone).getTime() + timing.hour * 3_600_000);
    if (at > after && due(timing, day)) return at;
  }
  throw new Error("This schedule never runs.");
}

/** The finished day, week (Monday to Sunday) or month that a report on this day is about. */
export function coveredPeriod(frequency: Frequency, day: string) {
  if (frequency === "DAILY") { const from = addDays(day, -1); return { from, to: from }; }
  if (frequency === "WEEKLY") { const to = addDays(day, -(weekdayOf(day) || 7)); return { from: addDays(to, -6), to }; }
  const to = addDays(`${day.slice(0, 7)}-01`, -1);
  return { from: `${to.slice(0, 7)}-01`, to };
}

export const MOST_TRIES = 4;
/** Waits longer after each failed try: 10, 40 and 160 minutes. */
export const retryAfter = (attempt: number, now: Date) => new Date(now.getTime() + 10 * 4 ** (attempt - 1) * 60_000);
/** These cannot get better by trying again. */
const FINAL = ["INVALID_RECIPIENT", "NO_RECIPIENTS", "MISSING_RECIPIENT", "EMAIL_NOT_CONFIGURED", "WHATSAPP_NOT_CONFIGURED", "SENDER_NOT_VERIFIED", "AUTH_FAILED", "CONSENT_NOT_GRANTED"];
export const canRetry = (reason?: string | null) => !FINAL.includes(reason ?? "");
