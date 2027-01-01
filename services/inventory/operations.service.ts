import "server-only";
import { z } from "zod";
import { can } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { round, toBase, type PackSize } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import { refreshAvailability } from "./availability.service";
import { ingredientRows } from "./catalog.service";
import {
  action, id, imageUrl, optionalId, optionalText, positive, quantity, seesCosts, text,
  type Actor, type Resource,
} from "./context";
import {
  consumeStock, getSettings, inTransaction, levelsOf, lockIngredient, logMovement, receiveStock, stockOf, type Db,
  type LockedIngredient,
} from "./stock.service";

const UNIT = text.min(1).max(10);
const packs = (item: LockedIngredient) => item.packSizes as unknown as PackSize[];
const inBase = (item: LockedIngredient, value: number, unit: string) => toBase(value, unit, item.baseUnit, packs(item));

async function after(actor: Actor, message: string) {
  await recordStaffActivitySafe(prisma, { restaurantId: actor.restaurantId, userId: actor.userId, action: message, entityType: "Inventory" });
  await refreshAvailability(actor.restaurantId);
}

/** A signed base-unit change: stock found adds a batch, stock lost is taken first-expired-first. */
async function applyChange(
  tx: Db,
  item: LockedIngredient,
  change: number,
  type: "STOCK_IN" | "STOCK_OUT" | "CORRECTION",
  reason: string,
  userName: string,
  locationId?: string | null
) {
  if (!change) return;
  if (change > 0) {
    await receiveStock(tx, item, { type, quantity: change, reason, userName, locationId });
  } else {
    const settings = await getSettings(tx, item.restaurantId);
    // A count reports what is really on the shelf, so it is never refused.
    await consumeStock(tx, item, {
      type, quantity: -change, reason, userName, locationId,
      strict: type !== "CORRECTION" && !settings.allowNegative,
    });
  }
}

const adjustSchema = z.object({
  ingredientId: id,
  type: z.enum(["STOCK_IN", "STOCK_OUT", "CORRECTION"]),
  direction: z.enum(["add", "remove"]).default("add"),
  quantity: positive,
  unit: UNIT,
  locationId: optionalId,
  reason: text.min(3, "Say why the stock is changing."),
});

async function decide(actor: Actor, adjustmentId: string, approve: boolean) {
  await inTransaction(async (tx) => {
    const claimed = await tx.stockAdjustment.updateMany({
      where: { id: adjustmentId, restaurantId: actor.restaurantId, status: "PENDING" },
      data: { status: approve ? "APPROVED" : "REJECTED", decidedBy: actor.name, decidedAt: new Date() },
    });
    if (!claimed.count) throw new ConflictError("This adjustment was already decided.");
    if (!approve) return;
    const row = await tx.stockAdjustment.findUniqueOrThrow({ where: { id: adjustmentId } });
    const item = await lockIngredient(tx, actor.restaurantId, row.ingredientId);
    await applyChange(tx, item, Number(row.quantity), row.type as "STOCK_IN", row.reason, actor.name, row.locationId);
  });
  if (approve) await after(actor, "Approved a stock adjustment");
}

export const adjustmentsResource: Resource = {
  permission: "inventory.stock",
  read: async (actor) => {
    const rows = await prisma.stockAdjustment.findMany({
      where: { restaurantId: actor.restaurantId },
      include: { ingredient: { select: { name: true, baseUnit: true } } },
      orderBy: { createdAt: "desc" },
      take: 300,
    });
    return {
      rows: rows.map((r) => ({
        id: r.id, ingredient: r.ingredient.name, baseUnit: r.ingredient.baseUnit, quantity: Number(r.quantity),
        type: r.type, reason: r.reason, status: r.status, requestedBy: r.requestedBy, decidedBy: r.decidedBy, at: r.createdAt,
      })),
      ingredients: (await ingredientRows(actor.restaurantId, false)).filter((i) => i.isActive),
      locations: await prisma.storageLocation.findMany({ where: { restaurantId: actor.restaurantId, isActive: true } }),
    };
  },
  actions: {
    create: action("inventory.stock", adjustSchema, async (actor, input) => {
      const settings = await getSettings(prisma, actor.restaurantId);
      const needsApproval = settings.adjustmentApproval && !can(actor, "inventory.approve");
      if (input.locationId && !(await prisma.storageLocation.count({ where: { id: input.locationId, restaurantId: actor.restaurantId } }))) {
        throw new NotFoundError("Storage location not found.");
      }
      const row = await inTransaction(async (tx) => {
        const item = await lockIngredient(tx, actor.restaurantId, input.ingredientId);
        const amount = inBase(item, input.quantity, input.unit);
        const removes = input.type === "STOCK_OUT" || (input.type === "CORRECTION" && input.direction === "remove");
        return tx.stockAdjustment.create({
          data: {
            restaurantId: actor.restaurantId, ingredientId: item.id, locationId: input.locationId,
            quantity: removes ? -amount : amount, type: input.type, reason: input.reason, requestedBy: actor.name,
          },
        });
      });
      if (needsApproval) return { pending: true };
      try {
        await decide(actor, row.id, true);
      } catch (error) {
        await prisma.stockAdjustment.delete({ where: { id: row.id } });
        throw error;
      }
      return { pending: false };
    }),
    decide: action("inventory.approve", z.object({ id, approve: z.boolean() }), (actor, input) => decide(actor, input.id, input.approve)),
    transfer: action(
      "inventory.stock",
      z.object({ ingredientId: id, fromId: optionalId, toId: id, quantity: positive, unit: UNIT }),
      async (actor, input) => {
        const target = await prisma.storageLocation.findFirst({ where: { id: input.toId, restaurantId: actor.restaurantId } });
        if (!target) throw new NotFoundError("Storage location not found.");
        await inTransaction(async (tx) => {
          const item = await lockIngredient(tx, actor.restaurantId, input.ingredientId);
          let left = inBase(item, input.quantity, input.unit);
          const { batches, onHand } = await stockOf(tx, item.id);
          const source = batches.filter((b) => b.locationId === input.fromId && Number(b.remaining) > 0);
          if (input.fromId === input.toId || source.reduce((s, b) => s + Number(b.remaining), 0) < left) {
            throw new ConflictError("That location does not hold enough to move.");
          }
          // Batches keep their cost and expiry, so quantity and value are unchanged.
          for (const batch of source) {
            const moved = Math.min(left, Number(batch.remaining));
            if (moved <= 0) break;
            await tx.ingredientBatch.update({ where: { id: batch.id }, data: { remaining: { decrement: moved } } });
            const created = await tx.ingredientBatch.create({ data: { ...batch, id: undefined, locationId: input.toId, received: moved, remaining: moved } });
            const common = { type: "TRANSFER" as const, balanceAfter: onHand, unitCost: Number(item.averageCost), userName: actor.name };
            await logMovement(tx, item, { ...common, quantity: -moved, batchId: batch.id, locationId: input.fromId, reason: `To ${target.name}` });
            await logMovement(tx, item, { ...common, quantity: moved, batchId: created.id, locationId: input.toId, reason: "Transfer in" });
            left = round(left - moved);
          }
        });
        await after(actor, "Transferred stock");
      }
    ),
  },
};

export const movementsResource: Resource = {
  permission: "inventory.view",
  read: async (actor) => {
    const rows = await prisma.stockMovement.findMany({
      where: { restaurantId: actor.restaurantId },
      include: { ingredient: { select: { name: true, baseUnit: true } } },
      orderBy: { createdAt: "desc" },
      take: 1000,
    });
    return {
      rows: rows.map((m) => ({
        id: m.id, ingredient: m.ingredient.name, baseUnit: m.ingredient.baseUnit, type: m.type,
        quantity: Number(m.quantity), previous: round(Number(m.balanceAfter) - (m.type === "RESERVATION" || m.type === "RELEASE" ? 0 : Number(m.quantity))),
        balance: Number(m.balanceAfter), cost: seesCosts(actor) ? Number(m.cost) : null,
        reason: m.reason, by: m.userName, at: m.createdAt,
      })),
    };
  },
};

export const expiryResource: Resource = {
  permission: "inventory.view",
  read: async (actor) => {
    const [batches, settings, suppliers] = await Promise.all([
      prisma.ingredientBatch.findMany({
        where: { restaurantId: actor.restaurantId, received: { gt: 0 } },
        include: { ingredient: { select: { name: true, baseUnit: true } }, location: { select: { name: true } } },
        orderBy: [{ expiresAt: { sort: "asc", nulls: "last" } }, { receivedAt: "desc" }],
        take: 1000,
      }),
      getSettings(prisma, actor.restaurantId),
      prisma.supplier.findMany({ where: { restaurantId: actor.restaurantId }, select: { id: true, name: true } }),
    ]);
    const names = new Map(suppliers.map((s) => [s.id, s.name]));
    return {
      warningDays: settings.expiryWarningDays,
      rows: batches.map((b) => ({
        id: b.id, ingredientId: b.ingredientId, ingredient: b.ingredient.name, baseUnit: b.ingredient.baseUnit,
        batchNumber: b.batchNumber, supplier: names.get(b.supplierId ?? "") ?? null, location: b.location?.name ?? null,
        received: Number(b.received), remaining: Number(b.remaining), receivedAt: b.receivedAt,
        manufacturedAt: b.manufacturedAt, expiresAt: b.expiresAt, cost: seesCosts(actor) ? Number(b.unitCost) : null,
      })),
    };
  },
};

const WASTE_REASONS = [
  "Expired Ingredients", "Damaged Products", "Incorrect Preparation", "Cancelled Order After Cooking",
  "Overproduction", "Customer Return", "Spillage", "Storage Damage", "Other",
] as const;

export const wastageResource: Resource = {
  permission: "inventory.wastage",
  read: async (actor) => {
    const rows = await prisma.wastage.findMany({
      where: { restaurantId: actor.restaurantId },
      include: { ingredient: { select: { name: true, baseUnit: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    return {
      reasons: WASTE_REASONS,
      rows: rows.map((w) => ({
        id: w.id, ingredient: w.ingredient.name, baseUnit: w.ingredient.baseUnit, quantity: Number(w.quantity),
        cost: seesCosts(actor) ? Number(w.cost) : null, reason: w.reason, alreadyConsumed: w.alreadyConsumed,
        notes: w.notes, imageUrl: w.imageUrl, by: w.userName, at: w.createdAt,
      })),
      ingredients: (await ingredientRows(actor.restaurantId, false)).filter((i) => i.isActive),
    };
  },
  actions: {
    record: action(
      "inventory.wastage",
      z.object({
        ingredientId: id, quantity: positive, unit: UNIT, reason: z.enum(WASTE_REASONS), batchId: optionalId,
        orderNumber: optionalText, alreadyConsumed: z.boolean().default(false), imageUrl, notes: optionalText,
      }),
      async (actor, input) => {
        const order = input.orderNumber
          ? await prisma.order.findFirst({ where: { restaurantId: actor.restaurantId, orderNumber: input.orderNumber } })
          : null;
        if (input.orderNumber && !order) throw new NotFoundError("Order not found.");
        await inTransaction(async (tx) => {
          const item = await lockIngredient(tx, actor.restaurantId, input.ingredientId);
          const amount = inBase(item, input.quantity, input.unit);
          let cost = round(amount * Number(item.averageCost), 2);
          // Ingredients used in cooking are already off the shelf: record the loss only.
          if (!input.alreadyConsumed) {
            const settings = await getSettings(tx, actor.restaurantId);
            cost = await consumeStock(tx, item, {
              type: "WASTAGE", quantity: amount, batchId: input.batchId, reason: input.reason,
              orderId: order?.id, userName: actor.name, strict: !settings.allowNegative,
            });
          }
          await tx.wastage.create({
            data: {
              restaurantId: actor.restaurantId, ingredientId: item.id, orderId: order?.id, quantity: amount, cost,
              reason: input.reason, alreadyConsumed: input.alreadyConsumed, imageUrl: input.imageUrl,
              notes: input.notes, userName: actor.name,
            },
          });
        });
        await after(actor, `Recorded wastage (${input.reason})`);
      }
    ),
  },
};

interface CountLine {
  ingredientId: string;
  name: string;
  baseUnit: string;
  unitCost: number;
  expected: number;
  counted: number | null;
  note: string;
}

export const stocktakingResource: Resource = {
  permission: "inventory.stock",
  read: async (actor) => {
    const rows = await prisma.stocktake.findMany({ where: { restaurantId: actor.restaurantId }, orderBy: { createdAt: "desc" }, take: 50 });
    const costs = seesCosts(actor);
    return {
      rows: rows.map((r) => ({
        ...r,
        lines: (r.lines as unknown as CountLine[]).map((l) => ({ ...l, unitCost: costs ? l.unitCost : null })),
      })),
      categories: await prisma.inventoryCategory.findMany({ where: { restaurantId: actor.restaurantId } }),
      locations: await prisma.storageLocation.findMany({ where: { restaurantId: actor.restaurantId } }),
    };
  },
  actions: {
    start: action("inventory.stock", z.object({ categoryId: optionalId, locationId: optionalId }), async (actor, input) => {
      const all = await ingredientRows(actor.restaurantId, true);
      const chosen = all.filter(
        (i) => i.isActive && (!input.categoryId || i.categoryId === input.categoryId) && (!input.locationId || i.locationId === input.locationId)
      );
      if (!chosen.length) throw new ConflictError("There are no ingredients to count in that selection.");
      const waiting = await prisma.stocktake.findMany({ where: { restaurantId: actor.restaurantId, status: "PENDING" }, select: { scope: true, lines: true } });
      const open = waiting.find((s) => (s.lines as unknown as CountLine[]).some((l) => chosen.some((i) => i.id === l.ingredientId)));
      // Two counts of one item would correct the same difference twice.
      if (open) throw new ConflictError(`Some of these items are in an open stocktake (${open.scope}). Finish or reject it first.`);
      const scope = input.categoryId ? chosen[0].category : input.locationId ? (chosen[0].location ?? "Location") : "All ingredients";
      const lines: CountLine[] = chosen.map((i) => ({
        ingredientId: i.id, name: i.name, baseUnit: i.baseUnit, unitCost: i.unitCost ?? 0, expected: i.onHand, counted: null, note: "",
      }));
      await prisma.stocktake.create({ data: { restaurantId: actor.restaurantId, scope, lines: lines as unknown as object[], startedBy: actor.name } });
    }),
    count: action(
      "inventory.stock",
      z.object({ id, counts: z.array(z.object({ ingredientId: id, counted: quantity, note: text.default("") })).max(2000), submit: z.boolean().default(false) }),
      async (actor, input) => {
        await inTransaction(async (tx) => {
          // Two people may count at once; the row lock keeps both sets of numbers.
          await tx.$queryRaw`SELECT "id" FROM "Stocktake" WHERE "id" = ${input.id} FOR UPDATE`;
          const session = await tx.stocktake.findFirst({ where: { id: input.id, restaurantId: actor.restaurantId, status: "PENDING", submittedAt: null } });
          if (!session) throw new ConflictError("This stocktake is no longer open.");
          const lines = session.lines as unknown as CountLine[];
          for (const entry of input.counts) {
            const line = lines.find((l) => l.ingredientId === entry.ingredientId);
            if (!line) continue;
            if (line.counted !== entry.counted) {
              // Compared with the books at the moment of counting, so later sales are not lost.
              line.expected = levelsOf(await tx.ingredientBatch.findMany({ where: { ingredientId: line.ingredientId, restaurantId: actor.restaurantId } })).onHand;
              line.counted = entry.counted;
            }
            line.note = entry.note;
          }
          await tx.stocktake.update({
            where: { id: session.id },
            data: { lines: lines as unknown as object[], submittedAt: input.submit ? new Date() : null },
          });
        });
      }
    ),
    decide: action("inventory.approve", z.object({ id, approve: z.boolean() }), async (actor, input) => {
      await inTransaction(async (tx) => {
        const claimed = await tx.stocktake.updateMany({
          where: { id: input.id, restaurantId: actor.restaurantId, status: "PENDING", ...(input.approve ? { submittedAt: { not: null } } : {}) },
          data: { status: input.approve ? "APPROVED" : "REJECTED", decidedBy: actor.name, decidedAt: new Date() },
        });
        if (!claimed.count) throw new ConflictError("Submit the counts first, or this stocktake is already closed.");
        if (!input.approve) return;
        const session = await tx.stocktake.findUniqueOrThrow({ where: { id: input.id } });
        const lines = (session.lines as unknown as CountLine[]).toSorted((a, b) => a.ingredientId.localeCompare(b.ingredientId));
        for (const line of lines) {
          if (line.counted === null || line.counted === line.expected) continue;
          const item = await lockIngredient(tx, actor.restaurantId, line.ingredientId);
          await applyChange(tx, item, round(line.counted - line.expected), "CORRECTION", line.note || "Stocktake", actor.name);
        }
      });
      if (input.approve) await after(actor, "Approved a stocktake");
    }),
  },
};
