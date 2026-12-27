import { AppError } from "@/lib/errors";

const hits = new Map<string, { count: number; resetAt: number }>();

/**
 * Fixed-window limit held in memory, so it applies per server instance.
 * It slows scripted abuse; it is not a substitute for an edge firewall.
 */
export function assertRateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
  if (hits.size > 10_000) hits.clear();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (++entry.count > limit) {
    throw new AppError("Too many requests. Please wait a moment and try again.", 429, "RATE_LIMITED");
  }
}

export const clientIp = (headers: Headers) =>
  headers.get("x-forwarded-for")?.split(",")[0].trim() || headers.get("x-real-ip") || "local";
