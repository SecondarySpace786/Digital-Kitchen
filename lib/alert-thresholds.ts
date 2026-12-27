import { z } from "zod";

const minutes = z.coerce.number().int().min(1).max(600);
const limit = z.object({ warning: minutes, critical: minutes });

export const thresholdsSchema = z.object({
  request: limit,
  approval: limit,
  kitchen: limit,
  bill: limit,
  cleaning: limit,
});

export type AlertThresholds = z.infer<typeof thresholdsSchema>;
export type AlertKind = keyof AlertThresholds;

export const DEFAULT_THRESHOLDS: AlertThresholds = {
  request: { warning: 2, critical: 5 },
  approval: { warning: 3, critical: 7 },
  kitchen: { warning: 20, critical: 30 },
  bill: { warning: 3, critical: 7 },
  cleaning: { warning: 5, critical: 10 },
};

export const ALERT_LABELS: Record<AlertKind, string> = {
  request: "Waiter request",
  approval: "Order approval",
  kitchen: "Kitchen preparation",
  bill: "Bill request",
  cleaning: "Table cleaning",
};

export const readThresholds = (stored: unknown): AlertThresholds =>
  thresholdsSchema.safeParse(stored).data ?? DEFAULT_THRESHOLDS;

export function alertLevel(since: string | null, limits: AlertThresholds[AlertKind], now: number) {
  if (!since) return null;
  const waited = Math.floor((now - new Date(since).getTime()) / 60_000);
  if (waited < limits.warning) return null;
  return { waited, critical: waited >= limits.critical };
}
