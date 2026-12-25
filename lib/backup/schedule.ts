import { z } from "zod";
import { getZonedParts, startOfZonedDay } from "@/lib/timezone";

export const scheduleSchema = z.object({
  enabled: z.boolean(),
  frequency: z.enum(["daily", "weekly", "monthly", "custom"]),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  /** 0 = Sunday. Used by weekly schedules. */
  weekday: z.number().int().min(0).max(6),
  dayOfMonth: z.number().int().min(1).max(28),
  everyDays: z.number().int().min(1).max(90),
  format: z.enum(["zip", "json"]),
  includeFiles: z.boolean(),
  retention: z.number().int().min(1).max(100),
  /** Set by the server when saved; anchors custom intervals. */
  anchor: z.string().optional(),
});

export type Schedule = z.infer<typeof scheduleSchema>;

export const DEFAULT_SCHEDULE: Schedule = {
  enabled: false,
  frequency: "daily",
  time: "03:00",
  weekday: 1,
  dayOfMonth: 1,
  everyDays: 3,
  format: "zip",
  includeFiles: true,
  retention: 7,
};

const DAY_MS = 86_400_000;

function matches(schedule: Schedule, dayStart: Date, timeZone: string) {
  const { year, month, day } = getZonedParts(dayStart, timeZone);
  const calendarDay = Date.UTC(year, month - 1, day);
  if (schedule.frequency === "weekly") return new Date(calendarDay).getUTCDay() === schedule.weekday;
  if (schedule.frequency === "monthly") return day === schedule.dayOfMonth;
  if (schedule.frequency === "custom") {
    const anchor = getZonedParts(new Date(schedule.anchor ?? 0), timeZone);
    const days = Math.round((calendarDay - Date.UTC(anchor.year, anchor.month - 1, anchor.day)) / DAY_MS);
    return days % schedule.everyDays === 0;
  }
  return true;
}

/** The nearest scheduled instant at or before `now` (step -1) or after it (step 1). */
function slot(schedule: Schedule, timeZone: string, now: Date, step: 1 | -1): Date | null {
  const [hours, minutes] = schedule.time.split(":").map(Number);
  for (let offset = 0; offset <= 92; offset++) {
    const dayStart = startOfZonedDay(now, timeZone, offset * step);
    const at = new Date(dayStart.getTime() + (hours * 60 + minutes) * 60_000);
    const onSide = step === -1 ? at <= now : at > now;
    if (onSide && matches(schedule, dayStart, timeZone)) return at;
  }
  return null;
}

export const nextRun = (schedule: Schedule, timeZone: string, now = new Date()) =>
  schedule.enabled ? slot(schedule, timeZone, now, 1) : null;

/** Due when a scheduled instant has passed with no backup since, and since the schedule was saved. */
export function isDue(schedule: Schedule, timeZone: string, lastRun: Date | null, now = new Date()) {
  if (!schedule.enabled) return false;
  const due = slot(schedule, timeZone, now, -1);
  if (!due || (schedule.anchor && due < new Date(schedule.anchor))) return false;
  return !lastRun || lastRun < due;
}
