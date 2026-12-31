import { addDays, localDay, startOfDay } from "@/lib/finance/period";
import { weekdayOf } from "./sums";

export interface Person { id: string; since: Date; active: boolean; schedule: { start: string; end: string; days: string[] } | null }
export interface Shift { userId: string; clockInAt: Date; clockOutAt: Date | null }

const MINUTE = 60_000;
const FULL_DAY = 480;
const GRACE = 10;
/** A shift nobody ended is not counted beyond this. */
const LONGEST = 16 * 60 * MINUTE;
const SHORT_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Joins overlapping shifts, so the same hour never counts twice. */
export function mergeShifts(shifts: readonly { from: number; to: number }[]) {
  const merged: { from: number; to: number }[] = [];
  for (const s of [...shifts].sort((a, b) => a.from - b.from)) {
    const last = merged.at(-1);
    if (last && s.from <= last.to) last.to = Math.max(last.to, s.to);
    else if (s.to > s.from) merged.push({ ...s });
  }
  return merged;
}

/** Hours, overtime and attendance per person. A night shift belongs to the day it began. */
export function staffHours(people: readonly Person[], shifts: readonly Shift[], range: { from: string; to: string; start: Date; end: Date }, timeZone: string, now: Date) {
  return people.map((person) => {
    const own = mergeShifts(shifts.filter((s) => s.userId === person.id).map((s) => {
      const from = s.clockInAt.getTime();
      return { from, to: Math.min((s.clockOutAt ?? now).getTime(), from + LONGEST) };
    }));
    const inside = own.map((s) => ({ day: localDay(new Date(s.from), timeZone), from: s.from, minutes: Math.max(0, Math.min(s.to, range.end.getTime()) - Math.max(s.from, range.start.getTime())) / MINUTE })).filter((s) => s.minutes > 0);
    const perDay = Map.groupBy(inside, (s) => s.day);
    let planned = 0, attended = 0, late = 0;
    const { schedule } = person;
    if (schedule && person.active) {
      const [hour, minute] = schedule.start.split(":").map(Number);
      const days = new Set(schedule.days.map((d) => d.slice(0, 3).toLowerCase()));
      for (let day = range.from; day <= range.to; day = addDays(day, 1)) {
        const start = startOfDay(day, timeZone).getTime() + (hour * 60 + minute) * MINUTE;
        if (start < person.since.getTime() || start + GRACE * MINUTE > now.getTime() || !days.has(SHORT_NAMES[weekdayOf(day)].toLowerCase())) continue;
        planned++;
        const arrivals = own.filter((s) => localDay(new Date(s.from), timeZone) === day);
        if (!arrivals.length) continue;
        attended++;
        if (arrivals[0].from > start + GRACE * MINUTE) late++;
      }
    }
    return {
      id: person.id, shifts: inside.length, minutes: Math.round(inside.reduce((s, x) => s + x.minutes, 0)), planned, attended, missed: planned - attended, late,
      overtime: Math.round([...perDay.values()].reduce((s, list) => s + Math.max(0, list.reduce((a, x) => a + x.minutes, 0) - FULL_DAY), 0)),
    };
  });
}
