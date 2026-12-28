import "server-only";
import { Prisma, type InventorySettings, type StockMovementType } from "@prisma/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { weightedAverage } from "@/lib/inventory/costing";
import { allocate, isExpired } from "@/lib/inventory/rules";
import { formatQuantity, round } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";

export type Db = Prisma.TransactionClient;

export const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

export async function getSettings(db: Db, restaurantId: string): Promise<Omit<InventorySettings, "id">> {
  return (
    (await db.inventorySettings.findUnique({ where: { restaurantId } })) ?? {
      restaurantId,
      enabled: false,
      enabledAt: null,
      deductOnApproval: false,
      allowNegative: false,
      adjustmentApproval: false,
      autoAvailability: false,
      expiryWarningDays: 7,
    }
  );
}

/** Row locks, taken in id order, so simultaneous orders queue instead of overselling. */
export async function lockIngredients(tx: Db, restaurantId: string, ids: string[]) {
  const unique = [...new Set(ids)].sort();
  if (!unique.length) return new Map<string, Awaited<ReturnType<Db["ingredient"]["findMany"]>>[number]>();
  await tx.$queryRaw`SELECT "id" FROM "Ingredient" WHERE "id" IN (${Prisma.join(unique)}) ORDER BY "id" FOR UPDATE`;
  const rows = await tx.ingredient.findMany({ where: { id: { in: unique }, restaurantId } });
  if (rows.length !== unique.length) throw new NotFoundError("Ingredient not found.");
  return new Map(rows.map((row) => [row.id, row]));
}

export async function lockIngredient(tx: Db, restaurantId: string, id: string) {
  return (await lockIngredients(tx, restaurantId, [id])).get(id)!;
}

export type LockedIngredient = Awaited<ReturnType<typeof lockIngredient>>;

export function levelsOf(batches: { remaining: Prisma.Decimal | number; expiresAt: Date | null }[], now = new Date()) {
  let onHand = 0;
  let expired = 0;
  for (const batch of batches) {
    const remaining = Number(batch.remaining);
    onHand += remaining;
    if (isExpired(batch.expiresAt, now)) expired += remaining;
  }
  return { onHand: round(onHand), expired: round(expired), usable: round(onHand - expired) };
}

export async function stockOf(tx: Db, ingredientId: string) {
  const batches = await tx.ingredientBatch.findMany({ where: { ingredientId, remaining: { not: 0 } } });
  return { batches, ...levelsOf(batches) };
}

export interface MovementInfo {
  reason?: string | null;
  orderId?: string | null;
  purchaseOrderId?: string | null;
  userName?: string | null;
}

export async function logMovement(
  tx: Db,
  ingredient: { id: string; restaurantId: string },
  movement: MovementInfo & {
    type: StockMovementType;
    quantity: number;
    balanceAfter: number;
    unitCost: number;
    batchId?: string | null;
    locationId?: string | null;
  }
) {
  await tx.stockMovement.create({
    data: {
      ...movement,
      ingredientId: ingredient.id,
      restaurantId: ingredient.restaurantId,
      cost: round(Math.abs(movement.quantity) * movement.unitCost, 2),
    },
  });
}

export interface Receipt extends MovementInfo {
  quantity: number;
  type: StockMovementType;
  unitCost?: number;
  batchNumber?: string | null;
  manufacturedAt?: Date | null;
  expiresAt?: Date | null;
  locationId?: string | null;
  supplierId?: string | null;
  purchaseItemId?: string | null;
}

/** Adds a batch and moves the weighted average cost. The ingredient must be locked. */
export async function receiveStock(tx: Db, ingredient: LockedIngredient, input: Receipt) {
  const { onHand, batches } = await stockOf(tx, ingredient.id);
  const unitCost = input.unitCost ?? Number(ingredient.averageCost);
  const average = weightedAverage(onHand, Number(ingredient.averageCost), input.quantity, unitCost);
  const locationId = input.locationId ?? ingredient.locationId;

  // Stock already overdrawn is paid back before anything is left to use.
  let remaining = input.quantity;
  for (const deficit of batches.filter((b) => Number(b.remaining) < 0)) {
    const covered = Math.min(-Number(deficit.remaining), remaining);
    if (covered <= 0) break;
    await tx.ingredientBatch.update({ where: { id: deficit.id }, data: { remaining: { increment: covered } } });
    remaining = round(remaining - covered);
  }

  const batch = await tx.ingredientBatch.create({
    data: {
      restaurantId: ingredient.restaurantId,
      ingredientId: ingredient.id,
      locationId,
      supplierId: input.supplierId,
      purchaseItemId: input.purchaseItemId,
      batchNumber: input.batchNumber,
      manufacturedAt: input.manufacturedAt,
      expiresAt: input.expiresAt,
      received: input.quantity,
      remaining,
      unitCost,
    },
  });
  await tx.ingredient.update({ where: { id: ingredient.id }, data: { averageCost: average } });
  ingredient.averageCost = new Prisma.Decimal(average);

  await logMovement(tx, ingredient, {
    type: input.type,
    quantity: input.quantity,
    balanceAfter: round(onHand + input.quantity),
    unitCost,
    batchId: batch.id,
    locationId,
    reason: input.reason,
    orderId: input.orderId,
    purchaseOrderId: input.purchaseOrderId,
    userName: input.userName,
  });
  return batch;
}

export interface Withdrawal extends MovementInfo {
  quantity: number;
  type: StockMovementType;
  /** Refuse rather than overdraw or take stock reserved for other orders. */
  strict: boolean;
  batchId?: string | null;
  locationId?: string | null;
}

/** Removes stock first-expired-first-out. Returns its cost at the current average. */
export async function consumeStock(tx: Db, ingredient: LockedIngredient, input: Withdrawal) {
  const { batches, onHand, usable } = await stockOf(tx, ingredient.id);
  const unitCost = Number(ingredient.averageCost);
  const pool = batches
    .filter((b) => (!input.batchId || b.id === input.batchId) && (!input.locationId || b.locationId === input.locationId))
    .map((b) => ({ ...b, remaining: Number(b.remaining) }));

  // A named batch may be expired: that is how expired stock is written off.
  const picked = input.batchId
    ? allocate(pool.map((b) => ({ ...b, expiresAt: null })), input.quantity, new Date())
    : allocate(pool, input.quantity, new Date());

  if (input.strict) {
    const free = input.batchId
      ? picked.shortage === 0
      : input.quantity <= round(usable - Number(ingredient.reserved)) && (!input.locationId || picked.shortage === 0);
    if (!free) {
      throw new ConflictError(
        `Not enough ${ingredient.name}: ${formatQuantity(input.quantity, ingredient.baseUnit)} needed, ${formatQuantity(Math.max(0, usable - Number(ingredient.reserved)), ingredient.baseUnit)} available.`
      );
    }
  }

  let balance = onHand;
  const take = async (batchId: string, quantity: number) => {
    await tx.ingredientBatch.update({ where: { id: batchId }, data: { remaining: { decrement: quantity } } });
    balance = round(balance - quantity);
    await logMovement(tx, ingredient, {
      type: input.type,
      quantity: -quantity,
      balanceAfter: balance,
      unitCost,
      batchId,
      reason: input.reason,
      orderId: input.orderId,
      purchaseOrderId: input.purchaseOrderId,
      userName: input.userName,
    });
  };
  for (const pick of picked.picks) await take(pick.id, pick.quantity);

  if (picked.shortage > 0) {
    const deficit =
      batches.find((b) => b.batchNumber === "DEFICIT") ??
      (await tx.ingredientBatch.create({
        data: { restaurantId: ingredient.restaurantId, ingredientId: ingredient.id, batchNumber: "DEFICIT", unitCost },
      }));
    await take(deficit.id, picked.shortage);
  }
  return round(input.quantity * unitCost, 2);
}

export const inTransaction = <T>(work: (tx: Db) => Promise<T>) => prisma.$transaction(work, TX_OPTIONS);
