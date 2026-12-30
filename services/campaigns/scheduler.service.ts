import "server-only";
import { after } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { localDay } from "@/lib/finance/period";
import { ensureOpen, expirePoints, readProgram } from "@/services/loyalty/ledger.service";
import { reviewLevel } from "@/services/loyalty/membership.service";
import { loyaltyReady } from "@/services/loyalty/ready";
import { expireVouchers } from "@/services/loyalty/voucher.service";
import { giveOccasionGifts, processEvents, runCalendarRules, sendExpiryNotices } from "./automation.service";
import { finishCampaigns, startDueCampaigns } from "./campaign.service";
import { deliverMessages } from "./message.service";

const LEASE_MS = 5 * 60_000;

/** Runs a job on one server at a time. A server that died keeps the job for at most five minutes. */
async function withLease<T>(restaurantId: string, name: string, work: () => Promise<T>): Promise<T | null> {
  const where = { restaurantId, name };
  await prisma.loyaltyJob.createMany({ data: [where], skipDuplicates: true });
  const leaseUntil = new Date(Date.now() + LEASE_MS);
  const { count } = await prisma.loyaltyJob.updateMany({ where: { ...where, OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }] }, data: { leaseUntil } });
  if (!count) return null;
  const release = (data: Prisma.LoyaltyJobUpdateManyMutationInput) => prisma.loyaltyJob.updateMany({ where: { ...where, leaseUntil }, data: { ...data, leaseUntil: null, lastRunAt: new Date(), runs: { increment: 1 } } });
  try {
    const result = await work();
    await release({ lastStatus: "OK", lastResult: result as Prisma.InputJsonValue });
    return result;
  } catch (error) {
    await release({ lastStatus: "FAILED", lastResult: { error: error instanceof Error ? error.message.slice(0, 300) : "Unknown" }, failures: { increment: 1 } });
    throw error;
  }
}

/** Every step runs even when an earlier one failed. The failures are reported together at the end. */
async function steps(list: Record<string, () => Promise<unknown>>) {
  const results: Record<string, unknown> = {};
  const failed: string[] = [];
  for (const [name, work] of Object.entries(list)) {
    try { results[name] = await work(); } catch (error) {
      console.error("[LOYALTY_JOB_ERROR]", name, error instanceof Error ? error.name : "unknown");
      failed.push(name);
    }
  }
  if (failed.length) throw new Error(`Failed: ${failed.join(", ")}`);
  return results;
}

async function reviewDueLevels(restaurantId: string, now: Date) {
  const settings = await readProgram(prisma, restaurantId);
  const due = await prisma.membership.findMany({ where: { restaurantId, levelUntil: { lte: now } }, select: { customerId: true }, take: 1000 });
  let changed = 0;
  for (const { customerId } of due) changed += Number(!!(await prisma.$transaction((tx) => reviewLevel(tx, restaurantId, customerId, settings, { now }), { timeout: 15_000, maxWait: 10_000 })));
  return { due: due.length, changed };
}

const clockFrom = (now: Date, started = Date.now()) => () => new Date(now.getTime() + Date.now() - started);

const daily = (restaurantId: string, now: Date) => steps({
  points: () => expirePoints(restaurantId, now), vouchers: () => expireVouchers(restaurantId, now), levels: () => reviewDueLevels(restaurantId, now),
  gifts: () => giveOccasionGifts(restaurantId, now), notices: () => sendExpiryNotices(restaurantId, now), calendar: () => runCalendarRules(restaurantId, now),
});

/** Messages queued by an earlier step are due a moment after `now`, so sending uses the time that has passed since. */
const campaigns = (restaurantId: string, now: Date, passed: () => Date) => steps({
  events: () => processEvents(restaurantId, { now }), started: () => startDueCampaigns(restaurantId, now), messages: () => deliverMessages(restaurantId, { now: passed() }), finished: () => finishCampaigns(restaurantId, passed()),
});

/** Everything that is due for one restaurant. Safe to call at any time, from any number of servers. */
export async function runLoyaltyJobs(restaurantId: string, now = new Date(), options: { force?: boolean } = {}) {
  const passed = clockFrom(now);
  if (!(await loyaltyReady())) return { daily: null, campaigns: null };
  await ensureOpen(restaurantId);
  const [{ timezone }, last] = await Promise.all([
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } }), prisma.loyaltyJob.findUnique({ where: { restaurantId_name: { restaurantId, name: "daily" } } }),
  ]);
  const done = !options.force && last?.lastStatus === "OK" && last.lastRunAt && localDay(last.lastRunAt, timezone) === localDay(now, timezone);
  return {
    daily: done ? null : await withLease(restaurantId, "daily", () => daily(restaurantId, now)),
    campaigns: await withLease(restaurantId, "campaigns", () => campaigns(restaurantId, now, passed)),
  };
}

export async function runAllLoyaltyJobs() {
  if (!(await loyaltyReady())) return { restaurants: 0, failed: 0 };
  const restaurants = await prisma.restaurant.findMany({ where: { isActive: true }, select: { id: true } });
  const until = Date.now() + 240_000;
  let failed = 0;
  let done = 0;
  for (const { id } of restaurants) {
    if (Date.now() > until) break;
    try { await runLoyaltyJobs(id); done++; } catch { failed++; }
  }
  return { restaurants: restaurants.length, done, failed };
}

const lastRun = new Map<string, number>();
/** Keeps things moving while staff have the app open, at most once a minute per server. The daily cron covers the rest. */
export function runLoyaltySoon(restaurantId: string) {
  if (Date.now() - (lastRun.get(restaurantId) ?? 0) < 60_000) return;
  lastRun.set(restaurantId, Date.now());
  after(() => runLoyaltyJobs(restaurantId).catch(() => undefined));
}

export const jobStatus = (restaurantId: string) => prisma.loyaltyJob.findMany({ where: { restaurantId }, orderBy: { name: "asc" } });
