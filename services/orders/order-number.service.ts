import "server-only";
import type { Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { logError } from "@/lib/log";
import { FIRST_ORDER_NUMBER, ORDER_NUMBER_SPACE, publicOrderNumber, randomSixDigitNumber } from "@/lib/order-number";
import { prisma } from "@/lib/prisma";
import { organizationReadyIn } from "@/services/organization/ready";
import { offlineReady, offlineReadyIn } from "@/services/offline/ready";

type Tx = Prisma.TransactionClient;

const RANDOM_ROUNDS = 8;
const WARN_AT_PERCENT = 80;

/** Writes each number to the register in the caller's transaction. A number that was ever given out is skipped. */
async function claim(tx: Tx, restaurantId: string, wanted: number[], orderIds: string[]) {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "IssuedOrderNumber" ("restaurantId", "value", "orderId")
    SELECT ${restaurantId}, w.value, w.id FROM unnest(${wanted}::int[], ${orderIds}::text[]) AS w(value, id)
    WHERE NOT EXISTS (SELECT 1 FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND o."orderNumber" = 'ORD-' || w.value)
    ON CONFLICT DO NOTHING RETURNING "value"`;
  return rows.map((row) => row.value);
}

/** Without the register a lock keeps two orders that are being saved together from taking the same number. */
async function claimByLock(tx: Tx, restaurantId: string, wanted: number[]) {
  const locked = await tx.$queryRaw<{ value: number }[]>`
    SELECT value FROM unnest(${wanted}::int[]) AS value WHERE pg_try_advisory_xact_lock(hashtext(${restaurantId}), value)`;
  const free = await tx.$queryRaw<{ value: number }[]>`
    SELECT value FROM unnest(${locked.map((row) => row.value)}::int[]) AS value
    WHERE NOT EXISTS (SELECT 1 FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND o."orderNumber" = 'ORD-' || value)`;
  return free.map((row) => row.value);
}

/** Reads every free number. Slow, so it runs only when guessing failed because few are left. */
async function findFree(tx: Tx, restaurantId: string, count: number, registered: boolean) {
  const rows = registered
    ? await tx.$queryRaw<{ value: number }[]>`
        SELECT free AS value FROM generate_series(${FIRST_ORDER_NUMBER}::int, ${FIRST_ORDER_NUMBER + ORDER_NUMBER_SPACE - 1}::int) AS free
        WHERE NOT EXISTS (SELECT 1 FROM "IssuedOrderNumber" n WHERE n."restaurantId" = ${restaurantId} AND n."value" = free)
          AND NOT EXISTS (SELECT 1 FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND o."orderNumber" = 'ORD-' || free)
        ORDER BY random() LIMIT ${count * 4}`
    : await tx.$queryRaw<{ value: number }[]>`
        SELECT free AS value FROM generate_series(${FIRST_ORDER_NUMBER}::int, ${FIRST_ORDER_NUMBER + ORDER_NUMBER_SPACE - 1}::int) AS free
        WHERE NOT EXISTS (SELECT 1 FROM "Order" o WHERE o."restaurantId" = ${restaurantId} AND o."orderNumber" = 'ORD-' || free)
        ORDER BY random() LIMIT ${count * 4}`;
  return rows.map((row) => row.value);
}

/** One new number for each order id, in the same order. Every way of making an order gets its number here. */
export async function issueOrderNumbers(tx: Tx, restaurantId: string, orderIds: string[], draw: () => number = randomSixDigitNumber) {
  const registered = await offlineReadyIn(tx);
  if (await organizationReadyIn(tx)) {
    const place = await tx.branch.findUnique({ where: { restaurantId }, select: { kind: true } });
    if (place?.kind === "WAREHOUSE") throw new AppError("A warehouse does not take orders.", 409, "WAREHOUSE");
  }
  const issued: number[] = [];
  const take = async (values: number[]) => {
    const wanted = [...new Set(values)].filter((value) => !issued.includes(value)).slice(0, orderIds.length - issued.length);
    if (!wanted.length) return;
    issued.push(...(registered ? await claim(tx, restaurantId, wanted, orderIds.slice(issued.length, issued.length + wanted.length)) : await claimByLock(tx, restaurantId, wanted)));
  };
  for (let round = 0; round < RANDOM_ROUNDS && issued.length < orderIds.length; round++) {
    await take(Array.from({ length: orderIds.length - issued.length }, draw));
  }
  if (issued.length < orderIds.length) {
    logError("ORDER_NUMBERS_RUNNING_OUT", new Error(`Random draws found no free number for restaurant ${restaurantId}.`));
    for (let round = 0; round < 3 && issued.length < orderIds.length; round++) {
      const free = await findFree(tx, restaurantId, orderIds.length - issued.length, registered);
      if (!free.length) break;
      await take(free);
    }
  }
  if (issued.length < orderIds.length) {
    throw new AppError("This restaurant has used every six-digit order number. Please contact support.", 503, "ORDER_NUMBERS_USED_UP");
  }
  return issued.map(publicOrderNumber);
}

export const issueOrderNumber = async (tx: Tx, restaurantId: string, orderId: string) => (await issueOrderNumbers(tx, restaurantId, [orderId]))[0];

/** How many of the 900,000 numbers are gone, so someone can act long before the last one. */
export async function orderNumberUsage(restaurantId: string) {
  const used = (await offlineReady())
    ? await prisma.issuedOrderNumber.count({ where: { restaurantId } })
    : await prisma.order.count({ where: { restaurantId, orderNumber: { startsWith: "ORD-" } } });
  const percent = Math.round((used / ORDER_NUMBER_SPACE) * 1000) / 10;
  return { used, total: ORDER_NUMBER_SPACE, percent, nearlyUsedUp: percent >= WARN_AT_PERCENT };
}
