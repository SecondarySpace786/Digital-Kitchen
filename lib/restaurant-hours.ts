import { getZonedParts } from "@/lib/timezone";

export interface RestaurantHoursInfo {
  openingTime?: string | null;
  closingTime?: string | null;
  openingDays?: string | null;
}

/**
 * Converts "HH:mm" (24h) to "h:mm AM/PM".
 */
export function formatTime24To12(raw?: string | null): string | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return raw;
  const hour24 = Number(match[1]);
  const minute = Number(match[2]);
  if (hour24 < 0 || hour24 > 23 || minute < 0 || minute > 59) return raw;
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

/**
 * Returns formatted restaurant timings string, e.g. "Mon - Sun · 11:00 AM – 11:00 PM".
 */
export function formatRestaurantTimings(hours: RestaurantHoursInfo): string | null {
  const open = formatTime24To12(hours.openingTime);
  const close = formatTime24To12(hours.closingTime);
  const days = hours.openingDays?.trim();

  if (!open && !close) {
    return days || null;
  }
  const timeRange =
    open && close ? `${open} – ${close}` : open ? `Opens ${open}` : `Closes ${close}`;

  return days ? `${days} · ${timeRange}` : timeRange;
}

/**
 * Computes whether the restaurant is currently open based on local time (supports overnight closing).
 */
export function isRestaurantOpenNow(
  openingTime?: string | null,
  closingTime?: string | null,
  now: Date = new Date()
): boolean | null {
  if (!openingTime || !closingTime) return null;
  const openMatch = openingTime.trim().match(/^(\d{1,2}):(\d{2})$/);
  const closeMatch = closingTime.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!openMatch || !closeMatch) return null;

  const openMinutes = Number(openMatch[1]) * 60 + Number(openMatch[2]);
  const closeMinutes = Number(closeMatch[1]) * 60 + Number(closeMatch[2]);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  if (openMinutes === closeMinutes) return true;
  if (closeMinutes > openMinutes) {
    return currentMinutes >= openMinutes && currentMinutes <= closeMinutes;
  }
  // Overnight schedule (e.g. 12:00 to 02:00)
  return currentMinutes >= openMinutes || currentMinutes <= closeMinutes;
}

/** Whether the restaurant is open by its own clock, wherever the server runs. Null when no hours are set. */
export const isOpenNow = (hours: RestaurantHoursInfo & { timezone: string }, now = new Date()) => {
  const { hour, minute } = getZonedParts(now, hours.timezone);
  return isRestaurantOpenNow(hours.openingTime, hours.closingTime, new Date(2000, 0, 1, hour, minute));
};
