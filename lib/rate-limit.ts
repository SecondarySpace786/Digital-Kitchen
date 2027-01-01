import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { tableCheck } from "@/lib/table-check";

const MAX_KEYS = 10_000;
const hits = new Map<string, { count: number; resetAt: number }>();
const shared = tableCheck(["RateLimit"], "prisma/phase09_5.sql", "PERFORMANCE_SETUP_NEEDED");

const tooMany = () => new AppError("Too many requests. Please wait a moment and try again.", 429, "RATE_LIMITED");

function makeRoom(now: number) {
  for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  // Still full of running limits: drop the oldest few instead of forgetting everyone.
  for (const key of hits.keys()) {
    if (hits.size < MAX_KEYS * 0.9) break;
    hits.delete(key);
  }
}

/** Fixed-window limit held in memory, so it applies per server instance. Costs nothing; use it for frequent calls. */
export function assertRateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
  if (hits.size >= MAX_KEYS) makeRoom(now);
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (++entry.count > limit) throw tooMany();
}

/** The same limit counted in the database, so it holds across every server instance. Falls back to memory. */
export async function assertSharedLimit(key: string, limit: number, windowMs: number) {
  assertRateLimit(key, limit, windowMs);
  let count: number;
  try {
    if (!(await shared.isReady())) return;
    // Keys can hold an address or a phone number, so only their hash is stored.
    const id = createHash("sha256").update(key).digest("base64url");
    // Counted on the database clock in UTC, whatever timezone the database is set to.
    const resetAt = Prisma.sql`now() AT TIME ZONE 'UTC' + ${windowMs} * interval '1 millisecond'`;
    const [row] = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimit" AS r ("key", "count", "resetAt") VALUES (${id}, 1, ${resetAt})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN r."resetAt" <= now() AT TIME ZONE 'UTC' THEN 1 ELSE r."count" + 1 END,
        "resetAt" = CASE WHEN r."resetAt" <= now() AT TIME ZONE 'UTC' THEN EXCLUDED."resetAt" ELSE r."resetAt" END
      RETURNING "count"`;
    count = row.count;
  } catch (error) {
    console.error("[RATE_LIMIT_STORE]", error instanceof Error ? error.message : error);
    return;
  }
  if (count > limit) throw tooMany();
}

export const clientIp = (headers: Headers) =>
  headers.get("x-forwarded-for")?.split(",")[0].trim() || headers.get("x-real-ip") || "local";
