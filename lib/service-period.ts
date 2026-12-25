const DEFAULT_OPEN_HOUR = 8;
const DEFAULT_CLOSE_HOUR = 23;

export function greetingForHour(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

export function serviceLabelForHour(hour: number): string {
  if (hour >= 5 && hour < 11) return "Breakfast service";
  if (hour >= 11 && hour < 16) return "Lunch service";
  return "Dinner service";
}

export function formatHourShort(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${hour >= 12 ? "PM" : "AM"}`;
}

function parseClock(value: string | null | undefined) {
  const match = value?.trim().match(/^(\d{1,2}):(\d{2})$/);
  return match ? { hour: Number(match[1]) % 24, minute: Number(match[2]) } : null;
}

/**
 * Hours to chart, starting at opening time (overnight schedules wrap past midnight).
 * Hours outside opening times are kept when they hold orders, so nothing is hidden.
 */
export function chartHours(
  hourlyOrders: number[],
  openingTime?: string | null,
  closingTime?: string | null
): number[] {
  const open = parseClock(openingTime);
  const close = parseClock(closingTime);
  const first = open?.hour ?? DEFAULT_OPEN_HOUR;
  const last = close
    ? (close.hour - (close.minute === 0 ? 1 : 0) + 24) % 24
    : DEFAULT_CLOSE_HOUR;
  const span = (last - first + 24) % 24;

  const position = (hour: number) => {
    const offset = (hour - first + 24) % 24;
    const isJustBeforeOpening = offset > span && 24 - offset < offset - span;
    return isJustBeforeOpening ? offset - 24 : offset;
  };

  return Array.from({ length: 24 }, (_, hour) => hour)
    .filter((hour) => (hour - first + 24) % 24 <= span || (hourlyOrders[hour] ?? 0) > 0)
    .sort((a, b) => position(a) - position(b));
}
