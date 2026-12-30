import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { ENTRY_TYPES, parseProgram, type EntryType, type ProgramSettings } from "@/lib/loyalty/program";
import { prisma } from "@/lib/prisma";

export type Tx = Prisma.TransactionClient;

export interface Actor { id: string | null; name: string }
export const SYSTEM: Actor = { id: null, name: "System" };

export async function readProgram(db: Tx, restaurantId: string): Promise<ProgramSettings> {
  const row = await db.loyaltyProgram.findUnique({ where: { restaurantId }, select: { settings: true } });
  return parseProgram(row?.settings);
}

const isOpen = async (db: Tx, restaurantId: string) => !!(await db.loyaltyProgram.findUnique({ where: { restaurantId }, select: { openedAt: true } }))?.openedAt;

/**
 * Records, once, what every customer had before the ledger existed. Balances are
 * read, never changed. Runs before the first points movement of a restaurant.
 */
export async function openLedger(tx: Tx, restaurantId: string) {
  if (await isOpen(tx, restaurantId)) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`loyalty-open:${restaurantId}`}))`;
  const program = await tx.loyaltyProgram.upsert({ where: { restaurantId }, create: { restaurantId }, update: {} });
  if (program.openedAt) return;

  await tx.$executeRaw`
    WITH known AS (
      SELECT c.id, c."loyaltyPoints" AS balance, COALESCE(SUM(t."pointsDelta"), 0)::int AS summed
      FROM "Customer" c LEFT JOIN "LoyaltyTransaction" t ON t."customerId" = c.id
      WHERE c."restaurantId" = ${restaurantId}
        AND NOT EXISTS (SELECT 1 FROM "LoyaltyEntry" e WHERE e."customerId" = c.id)
      GROUP BY c.id HAVING c."loyaltyPoints" <> 0 OR COUNT(t.id) > 0
    ), moved AS (
      INSERT INTO "LoyaltyTransaction" (id, "restaurantId", "customerId", "pointsDelta", reason)
      SELECT 'open_' || id, ${restaurantId}, id, balance - summed, 'Opening balance' FROM known
      ON CONFLICT (id) DO NOTHING
    )
    INSERT INTO "LoyaltyEntry" (id, "restaurantId", "customerId", "transactionId", type, key, "balanceBefore", "balanceAfter", remaining)
    SELECT 'open_' || id, ${restaurantId}, id, 'open_' || id, 'OPENING', 'open:' || id, summed, balance, GREATEST(0, balance) FROM known
    ON CONFLICT DO NOTHING`;
  // Orders finished before the ledger still count towards levels and first-order rules.
  await tx.$executeRaw`
    INSERT INTO "LoyaltyPurchase" (id, "restaurantId", "customerId", "orderId", channel, amount, points, "completedAt", "updatedAt")
    SELECT 'open_' || o.id, o."restaurantId", o."customerId", o.id, o."orderType"::text, GREATEST(0, o.subtotal - o."discountAmount"),
      COALESCE((SELECT GREATEST(0, SUM(t."pointsDelta")) FROM "LoyaltyTransaction" t WHERE t."orderId" = o.id AND t."customerId" = o."customerId" AND t."pointsDelta" > 0 AND t.reason NOT LIKE '%feedback%'), 0)::int,
      COALESCE(o."completedAt", o."updatedAt"), now()
    FROM "Order" o
    WHERE o."restaurantId" = ${restaurantId} AND o."customerId" IS NOT NULL AND o.status::text = 'COMPLETED' AND o."totalAmount" > 0
      AND EXISTS (SELECT 1 FROM "Payment" p WHERE p."orderId" = o.id AND p.status::text = 'SUCCEEDED')
    ON CONFLICT DO NOTHING`;
  // The reward customers know from before, so their points stay worth what they were.
  await tx.loyaltyReward.createMany({
    data: [{ restaurantId, name: "15% off your order", description: "15% off the food on one order.", type: "PERCENT", points: 50, config: { percent: 15 } }], skipDuplicates: true,
  });
  if (parseProgram(program.settings).autoEnroll) {
    await tx.$executeRaw`
      INSERT INTO "Membership" (id, "restaurantId", "customerId", number, "cardToken", "referralCode", source, "joinedAt", "updatedAt")
      SELECT 'open_' || c.id, c."restaurantId", c.id, 'M' || upper(substr(md5(gen_random_uuid()::text), 1, 8)),
        replace(gen_random_uuid()::text, '-', ''), upper(substr(md5(gen_random_uuid()::text), 1, 8)), 'EXISTING', c."createdAt", now()
      FROM "Customer" c
      WHERE c."restaurantId" = ${restaurantId} AND EXISTS (SELECT 1 FROM "LoyaltyEntry" e WHERE e."customerId" = c.id)
      ON CONFLICT DO NOTHING`;
  }
  await tx.loyaltyProgram.update({ where: { restaurantId }, data: { openedAt: new Date() } });
}

export async function ensureOpen(restaurantId: string) {
  if (!(await isOpen(prisma, restaurantId))) await prisma.$transaction((tx) => openLedger(tx, restaurantId), { timeout: 60_000, maxWait: 15_000 });
}

/** Makes everything that changes one customer's points or rewards wait its turn. */
export async function lockCustomer(tx: Tx, restaurantId: string, customerId: string) {
  const [row] = await tx.$queryRaw<{ id: string; loyaltyPoints: number; name: string | null; email: string | null; phone: string | null }[]>`
    SELECT id, "loyaltyPoints", name, email, phone FROM "Customer" WHERE id = ${customerId} AND "restaurantId" = ${restaurantId} FOR UPDATE`;
  if (!row) throw new NotFoundError("Customer not found.");
  return row;
}

export interface Movement {
  restaurantId: string;
  customerId: string;
  type: EntryType;
  /** Positive gives, negative takes. */
  points: number;
  key: string;
  reason: string;
  orderId?: string | null;
  source?: { type: string; id: string };
  expiresAt?: Date | null;
  actor?: Actor;
  /** Takes whatever is left when there are not enough points, instead of refusing. */
  upToBalance?: boolean;
  /** Points moving between "held" and "used" keep their place in the expiry order. */
  internal?: boolean;
  /** The entry whose points are taken first. */
  fromEntry?: string;
}

export interface Posted { points: number; balance: number; expiresAt: Date | null }

/** The only writer of points. The same key never moves points twice, and a balance never drops below zero. */
export async function post(tx: Tx, move: Movement): Promise<Posted | null> {
  await openLedger(tx, move.restaurantId);
  const customer = await lockCustomer(tx, move.restaurantId, move.customerId);
  const unique = { restaurantId_key: { restaurantId: move.restaurantId, key: move.key } };
  if (await tx.loyaltyEntry.findUnique({ where: unique, select: { id: true } })) return null;

  const before = customer.loyaltyPoints;
  const points = move.points < 0 && move.upToBalance ? Math.max(move.points, -before) : move.points;
  if (before + points < 0) throw new ConflictError(`Only ${before} points are available.`, { code: "INSUFFICIENT_LOYALTY_POINTS", available: before });
  const after = before + points;

  let expiresAt = move.expiresAt ?? null;
  if (points < 0 && !move.internal) expiresAt = await spendLots(tx, move.customerId, -points, move.fromEntry);
  await tx.customer.update({ where: { id: move.customerId }, data: { loyaltyPoints: after } });
  const transactionId = randomUUID();
  await tx.loyaltyTransaction.create({
    data: { id: transactionId, restaurantId: move.restaurantId, customerId: move.customerId, orderId: move.orderId ?? null, pointsDelta: points, reason: move.reason },
  });
  await tx.loyaltyEntry.create({
    data: {
      restaurantId: move.restaurantId, customerId: move.customerId, transactionId, type: move.type, key: move.key, balanceBefore: before, balanceAfter: after,
      remaining: points > 0 && !move.internal ? points : 0, expiresAt, orderId: move.orderId ?? null, sourceType: move.source?.type ?? null, sourceId: move.source?.id ?? null,
      actorId: move.actor?.id ?? null, actorName: move.actor?.name ?? SYSTEM.name,
    },
  });
  return { points, balance: after, expiresAt };
}

/** Uses the points that expire soonest. Returns the latest expiry among them, for giving them back. */
async function spendLots(tx: Tx, customerId: string, points: number, first?: string) {
  const lots = await tx.loyaltyEntry.findMany({
    where: { customerId, remaining: { gt: 0 } }, orderBy: [{ expiresAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], select: { id: true, remaining: true, expiresAt: true },
  });
  if (first) lots.sort((a, b) => Number(b.id === first) - Number(a.id === first));
  let left = points;
  let latest: Date | null | undefined;
  for (const lot of lots) {
    if (!left) break;
    const taken = Math.min(left, lot.remaining);
    await tx.loyaltyEntry.update({ where: { id: lot.id }, data: { remaining: lot.remaining - taken } });
    left -= taken;
    if (latest !== null) latest = lot.expiresAt === null || !latest || lot.expiresAt > latest ? lot.expiresAt : latest;
  }
  return latest ?? null;
}

interface Hold { restaurantId: string; customerId: string; ref: string; label: string; orderId?: string | null }

/** Sets points aside. They leave the balance now and are either used or given back later. */
export const holdPoints = (tx: Tx, hold: Hold, points: number) =>
  post(tx, { ...hold, type: "RESERVED", points: -points, key: `hold:${hold.ref}`, reason: `Set aside: ${hold.label}` });

const holdOf = (tx: Tx, hold: Hold) => tx.loyaltyEntry.findUnique({
  where: { restaurantId_key: { restaurantId: hold.restaurantId, key: `hold:${hold.ref}` } }, include: { transaction: { select: { pointsDelta: true } } },
});

/** Turns points set aside into points used. The balance does not change again. */
export async function spendHold(tx: Tx, hold: Hold) {
  const held = await holdOf(tx, hold);
  if (!held) return;
  const points = -held.transaction.pointsDelta;
  const released = await post(tx, { ...hold, type: "RELEASED", points, key: `settle:${hold.ref}`, reason: `Released to use: ${hold.label}`, internal: true });
  if (released) await post(tx, { ...hold, type: "REDEEMED", points: -points, key: `use:${hold.ref}`, reason: `Used: ${hold.label}`, internal: true });
}

/** Gives points back, whether they were only set aside or already used on an order that was undone. */
export async function returnHold(tx: Tx, hold: Hold, reason: string, actor?: Actor) {
  const held = await holdOf(tx, hold);
  if (!held) return 0;
  const used = await tx.loyaltyEntry.count({ where: { restaurantId: hold.restaurantId, key: `use:${hold.ref}` } });
  const points = -held.transaction.pointsDelta;
  const back = await post(tx, { ...hold, type: used ? "REFUNDED" : "RELEASED", points, key: `return:${hold.ref}`, reason, expiresAt: held.expiresAt, actor });
  return back?.points ?? 0;
}

export const expiryFor = (settings: ProgramSettings, now = new Date()) =>
  settings.earn.expiryDays === null ? null : new Date(now.getTime() + settings.earn.expiryDays * 86_400_000);

/** Removes points whose time has run out, one entry at a time, so a stopped run can simply continue. */
export async function expirePoints(restaurantId: string, now = new Date(), limit = 500) {
  const due = await prisma.loyaltyEntry.findMany({
    where: { restaurantId, remaining: { gt: 0 }, expiresAt: { lte: now } }, orderBy: { expiresAt: "asc" }, take: limit, select: { id: true, customerId: true },
  });
  let expired = 0;
  for (const { id, customerId } of due) {
    expired += await prisma.$transaction(async (tx) => {
      await lockCustomer(tx, restaurantId, customerId);
      const entry = await tx.loyaltyEntry.findUnique({ where: { id }, select: { remaining: true } });
      if (!entry?.remaining) return 0;
      const done = await post(tx, { restaurantId, customerId, type: "EXPIRED", points: -entry.remaining, key: `expire:${id}:${entry.remaining}`, reason: "Points expired", fromEntry: id, upToBalance: true });
      return -(done?.points ?? 0);
    }, { timeout: 15_000, maxWait: 10_000 });
  }
  return { entries: due.length, points: expired };
}

/**
 * Makes the history agree with balances that were written from outside, such as a restored
 * backup. The balance customers see is kept; the difference becomes a visible entry.
 */
export async function matchBalances(tx: Tx, restaurantId: string, reason: string) {
  if (!(await isOpen(tx, restaurantId))) return 0;
  const rows = (await readBalances(tx, restaurantId)).filter((r) => !r.ok);
  for (const { customerId, balance, ledger, unspent } of rows) {
    if (unspent > balance) await spendLots(tx, customerId, unspent - balance);
    const id = randomUUID();
    await tx.loyaltyTransaction.create({ data: { id, restaurantId, customerId, pointsDelta: balance - ledger, reason } });
    await tx.loyaltyEntry.create({
      data: { restaurantId, customerId, transactionId: id, type: "ADJUSTMENT", key: `match:${id}`, balanceBefore: ledger, balanceAfter: balance, remaining: Math.max(0, balance - unspent) },
    });
  }
  return rows.length;
}

export interface Mismatch { customerId: string; name: string | null; balance: number; ledger: number; unspent: number }

/** Customers whose balance does not match their history. A healthy restaurant has none. */
export async function reconcile(restaurantId: string): Promise<{ checked: number; mismatches: Mismatch[] }> {
  await ensureOpen(restaurantId);
  const rows = await readBalances(prisma, restaurantId);
  return { checked: rows.length, mismatches: rows.filter((r) => !r.ok).map(({ customerId, name, balance, ledger, unspent }) => ({ customerId, name, balance, ledger, unspent })) };
}

const readBalances = (db: Tx, restaurantId: string) => db.$queryRaw<(Mismatch & { ok: boolean })[]>`
    SELECT c.id AS "customerId", c.name, c."loyaltyPoints" AS balance, COALESCE(t.total, 0)::int AS ledger, COALESCE(e.unspent, 0)::int AS unspent,
      (c."loyaltyPoints" = COALESCE(t.total, 0) AND c."loyaltyPoints" = COALESCE(e.unspent, 0)) AS ok
    FROM "Customer" c
    LEFT JOIN (SELECT "customerId", SUM("pointsDelta") AS total FROM "LoyaltyTransaction" WHERE "restaurantId" = ${restaurantId} GROUP BY 1) t ON t."customerId" = c.id
    LEFT JOIN (SELECT "customerId", SUM(remaining) AS unspent FROM "LoyaltyEntry" WHERE "restaurantId" = ${restaurantId} GROUP BY 1) e ON e."customerId" = c.id
    WHERE c."restaurantId" = ${restaurantId}`;

export const entryLabel = (type: string) => ENTRY_TYPES[type as EntryType] ?? type;
