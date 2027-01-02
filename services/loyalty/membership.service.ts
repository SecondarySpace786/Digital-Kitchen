import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import type { Membership, MembershipLevel } from "@prisma/client";
import { toMinor } from "@/lib/finance/money";
import { nextLevel, standing, type LevelRule, type MemberStats } from "@/lib/loyalty/levels";
import type { ProgramSettings } from "@/lib/loyalty/program";
import { lockCustomer, readProgram, SYSTEM, type Actor, type Tx } from "./ledger.service";
import { walletOf } from "./wallet.service";

const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const readable = (length: number) => Array.from({ length }, () => LETTERS[randomInt(LETTERS.length)]).join("");

/** Random, so neither a member number nor a card can be guessed from another one. */
const newIdentity = () => ({ number: `M${readable(8)}`, cardToken: randomBytes(16).toString("hex"), referralCode: readable(8) });

/** Something that happened, for automations to answer. The key keeps a repeat from counting twice. */
export async function recordEvent(tx: Tx, event: { restaurantId: string; customerId: string; type: string; key: string; orderId?: string | null; data?: object }) {
  await tx.loyaltyEvent.createMany({ data: [{ ...event, data: event.data ?? {} }], skipDuplicates: true });
}

export async function enroll(tx: Tx, restaurantId: string, customerId: string, source: string, actor: Actor = SYSTEM): Promise<Membership> {
  await lockCustomer(tx, restaurantId, customerId);
  const existing = await tx.membership.findUnique({ where: { customerId } });
  if (existing) return existing;
  const member = await tx.membership.create({ data: { restaurantId, customerId, source, ...newIdentity() } });
  await tx.membershipEvent.create({ data: { restaurantId, customerId, kind: "JOINED", actorName: actor.name } });
  await recordEvent(tx, { restaurantId, customerId, type: "JOINED", key: `joined:${customerId}` });
  await reviewLevel(tx, restaurantId, customerId, await readProgram(tx, restaurantId));
  return tx.membership.findUniqueOrThrow({ where: { id: member.id } });
}

export const levelRule = (level: MembershipLevel): LevelRule & { name: string; multiplier: number; discountPercent: number } => ({
  id: level.id, rank: level.rank, name: level.name, isActive: level.isActive, minSpend: Number(level.minSpend), minOrders: level.minOrders, minPoints: level.minPoints,
  multiplier: Number(level.multiplier), discountPercent: Number(level.discountPercent),
});

export const periodStart = (settings: ProgramSettings, now = new Date()) =>
  settings.levels.periodDays === null ? new Date(0) : new Date(now.getTime() - settings.levels.periodDays * 86_400_000);

export async function memberStats(db: Tx, customerId: string, settings: ProgramSettings, now = new Date()): Promise<MemberStats> {
  const { ids } = await walletOf(db, customerId);
  const sums = await db.loyaltyPurchase.aggregate({
    where: { customerId: { in: ids }, counts: true, completedAt: { gte: periodStart(settings, now) } }, _sum: { amount: true, points: true }, _count: true,
  });
  return { spend: Number(sums._sum.amount ?? 0), orders: sums._count, points: sums._sum.points ?? 0 };
}

/** Brings one member's level in line with the rules and keeps a record of every change. */
export async function reviewLevel(tx: Tx, restaurantId: string, customerId: string, settings: ProgramSettings, options: { refunded?: boolean; now?: Date } = {}) {
  const now = options.now ?? new Date();
  const [member, rows] = await Promise.all([
    tx.membership.findUnique({ where: { customerId } }),
    tx.membershipLevel.findMany({ where: { restaurantId } }),
  ]);
  if (!member || !rows.length) return null;
  const levels = rows.map(levelRule);
  const current = levels.find((l) => l.id === member.levelId) ?? null;
  const result = standing({
    levels, stats: await memberStats(tx, customerId, settings, now), current, until: member.levelUntil, locked: member.levelLocked, now, rules: settings.levels, refunded: options.refunded,
  });
  if (!result.change) return null;
  await setLevel(tx, member, current?.name ?? null, result.level, result.change, settings, { now });
  if (result.change === "UPGRADED") {
    await recordEvent(tx, { restaurantId, customerId, type: "LEVEL_UP", key: `level:${customerId}:${result.level!.id}:${now.getTime()}`, data: { from: current?.name ?? null, to: result.level!.name } });
  }
  return result;
}

export async function setLevel(
  tx: Tx, member: Membership, from: string | null, level: { id: string; name: string } | null, kind: string, settings: ProgramSettings,
  options: { now?: Date; actor?: Actor; reason?: string; locked?: boolean } = {},
) {
  const now = options.now ?? new Date();
  const until = level ? new Date(now.getTime() + settings.levels.validDays * 86_400_000) : null;
  await tx.membership.update({
    where: { id: member.id },
    data: { levelId: level?.id ?? null, levelUntil: until, levelLocked: options.locked ?? false, ...(kind === "RENEWED" ? {} : { levelSince: now }) },
  });
  if (kind === "RENEWED") return;
  await tx.membershipEvent.create({
    data: { restaurantId: member.restaurantId, customerId: member.customerId, kind, fromLevel: from, toLevel: level?.name ?? null, reason: options.reason ?? null, actorName: options.actor?.name ?? SYSTEM.name },
  });
}

/** Where a member stands and what the next level still needs. */
export async function memberProgress(db: Tx, restaurantId: string, member: Membership, settings: ProgramSettings) {
  const levels = (await db.membershipLevel.findMany({ where: { restaurantId, isActive: true }, orderBy: { rank: "asc" } }));
  const rules = levels.map(levelRule);
  const current = rules.find((l) => l.id === member.levelId) ?? null;
  const stats = await memberStats(db, member.customerId, settings);
  return { levels, current: levels.find((l) => l.id === member.levelId) ?? null, stats, next: nextLevel(rules, current?.rank ?? -Infinity, stats, settings.levels.match) };
}

export const reaches = (value: number, before: number, after: number) => toMinor(before) < toMinor(value) && toMinor(after) >= toMinor(value);
