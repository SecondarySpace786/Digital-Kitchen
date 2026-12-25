export const MINUTE_MS = 60_000;

/** Whole minutes since the start, never negative if the device clock runs behind. */
export function elapsedMinutes(startedAt: string, now: number) {
  return Math.max(0, Math.floor((now - Date.parse(startedAt)) / MINUTE_MS));
}

export function formatShiftDuration(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}
