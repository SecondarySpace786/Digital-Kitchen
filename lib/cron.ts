import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { UnauthorizedError } from "@/lib/errors";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Scheduled jobs are called with `Authorization: Bearer $CRON_SECRET`. */
export function assertCron(headers: Headers) {
  const secret = process.env.CRON_SECRET;
  const given = headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) throw new UnauthorizedError();
}
