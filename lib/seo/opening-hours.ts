import type { RestaurantHoursInfo } from "@/lib/restaurant-hours";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayIndex = (word: string) => DAYS.findIndex((day) => word.length >= 3 && day.toLowerCase().startsWith(word.toLowerCase()));

/** Reads days the owner typed, such as "Mon - Sat" or "Mon, Wed & Fri". Null when they cannot be understood. */
export function openDays(text: string | null | undefined): string[] | null {
  const typed = text?.trim().replace(/\bto\b/gi, "-").replace(/[–—]/g, "-") ?? "";
  if (/^(daily|every ?day|all (days|week)|7 days( a week)?)$/i.test(typed)) return DAYS;
  const open = new Set<number>();
  for (const part of typed.split(/,|&|\band\b/i).map((p) => p.trim())) {
    const ends = part.split(/\s*-\s*/).map(dayIndex);
    if (!part || ends.length > 2 || ends.includes(-1)) return null;
    const [from, to = from] = ends;
    for (let i = from; ; i = (i + 1) % 7) {
      open.add(i);
      if (i === to) break;
    }
  }
  return DAYS.filter((_, i) => open.has(i));
}

const time = (raw: string | null | undefined) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw?.trim() ?? "");
  return match && Number(match[1]) < 24 && Number(match[2]) < 60 ? `${match[1].padStart(2, "0")}:${match[2]}` : null;
};

/** Opening hours for search engines. Nothing is published unless both the days and the times are clear. */
export function openingHoursSpecification(hours: RestaurantHoursInfo) {
  const [opens, closes, dayOfWeek] = [time(hours.openingTime), time(hours.closingTime), openDays(hours.openingDays)];
  if (!opens || !closes || !dayOfWeek?.length) return undefined;
  const allDay = opens === closes;
  return [{ "@type": "OpeningHoursSpecification", dayOfWeek, opens: allDay ? "00:00" : opens, closes: allDay ? "23:59" : closes }];
}
