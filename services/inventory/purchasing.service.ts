import "server-only";
import { z } from "zod";
import type { Prisma, PurchaseStatus } from "@prisma/client";
import { recordStaffActivitySafe } from "@/lib/activity";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { round, unitFactor, UNITS, type PackSize } from "@/lib/inventory/units";
import { prisma } from "@/lib/prisma";
import { refreshAvailability } from "./availability.service";
import { ingredientRows } from "./catalog.service";
import {
  action, assertCan, id, imageUrl, money, optionalDate, optionalId, optionalText, positive, quantity, seesCosts, text,
  type Actor, type Resource,
} from "./context";
import { consumeStock, inTransaction, lockIngredient, lockIngredients, receiveStock, type Db } from "./stock.service";

const RECEIVABLE: PurchaseStatus[] = ["APPROVED", "ORDERED", "PARTIALLY_RECEIVED"];

const purchaseInclude = {
  items: { include: { ingredient: true } },
  supplier: { select: { name: true, phone: true, whatsapp: true } },
  payments: true,
} satisfies Prisma.PurchaseOrderInclude;

type Purchase = Prisma.PurchaseOrderGetPayload<{ include: typeof purchaseInclude }>;

/** Tax, transport and discount are spread over lines, giving the true cost of each. */
function landedRate(purchase: { discount: unknown; tax: unknown; transport: unknown; otherCharges: unknown }, subtotal: number) {
  if (!subtotal) return 1;
  const extras = Number(purchase.tax) + Number(purchase.transport) + Number(purchase.otherCharges) - Number(purchase.discount);
  return (subtotal + extras) / subtotal;
}

function totalsOf(purchase: Purchase) {
  const sum = (amount: (item: Purchase["items"][number]) => number) =>
    purchase.items.reduce((total, item) => total + amount(item) * Number(item.unitPrice), 0);
  const subtotal = sum((i) => Number(i.quantity));
  const rate = landedRate(purchase, subtotal);
  const returned = purchase.payments.filter((p) => p.kind === "RETURN_CREDIT").reduce((s, p) => s + Number(p.amount), 0);
  return {
    total: Number(purchase.total),
    receivedValue: round(sum((i) => Number(i.received)) * rate, 2),
    paid: round(purchase.payments.filter((p) => p.kind === "PAYMENT").reduce((s, p) => s + Number(p.amount), 0), 2),
    returned: round(returned, 2),
  };
}

/** A supplier is owed for what arrived, less payments and returns. Negative means paid in advance. */
export async function supplierBalances(restaurantId: string) {
  const [suppliers, purchases, payments] = await Promise.all([
    prisma.supplier.findMany({ where: { restaurantId }, orderBy: { name: "asc" }, include: { ingredients: { select: { name: true } } } }),
    prisma.purchaseOrder.findMany({ where: { restaurantId }, include: purchaseInclude, orderBy: { orderDate: "desc" } }),
    prisma.supplierPayment.findMany({ where: { restaurantId }, orderBy: { paidAt: "desc" } }),
  ]);
  const now = new Date();
  return suppliers.map((supplier) => {
    const own = purchases.filter((p) => p.supplierId === supplier.id);
    const entries = payments.filter((p) => p.supplierId === supplier.id);
    const received = own.reduce((s, p) => s + totalsOf(p).receivedValue, 0);
    const settled = entries.reduce((s, p) => s + Number(p.amount), 0);
    const outstanding = round(Number(supplier.openingBalance) + received - settled, 2);
    const notYetDue = own.filter((p) => p.dueAt && p.dueAt >= now).reduce((s, p) => s + totalsOf(p).receivedValue, 0);
    return {
      ...supplier,
      openingBalance: Number(supplier.openingBalance),
      ingredients: supplier.ingredients.map((i) => i.name),
      totalPurchases: round(received, 2),
      totalPaid: round(entries.filter((p) => p.kind === "PAYMENT").reduce((s, p) => s + Number(p.amount), 0), 2),
      outstanding,
      overdue: round(Math.max(0, outstanding - notYetDue), 2),
      upcomingDeliveries: own.filter((p) => RECEIVABLE.includes(p.status)).length,
      statement: [
        ...own.filter((p) => totalsOf(p).receivedValue > 0).map((p) => ({ at: p.orderDate, label: `Purchase ${p.number}`, debit: totalsOf(p).receivedValue, credit: 0 })),
        ...entries.map((p) => ({ at: p.paidAt, label: p.kind === "PAYMENT" ? `Payment ${p.reference ?? p.method ?? ""}`.trim() : "Return credit", debit: 0, credit: Number(p.amount) })),
      ].sort((a, b) => a.at.getTime() - b.at.getTime()),
    };
  });
}

/** Latest landed cost per base unit of each ingredient from each supplier. */
async function priceComparison(restaurantId: string) {
  const items = await prisma.purchaseOrderItem.findMany({
    where: { received: { gt: 0 }, purchaseOrder: { restaurantId } },
    include: { ingredient: true, purchaseOrder: { include: { supplier: true, items: true } } },
    orderBy: { purchaseOrder: { orderDate: "desc" } },
    take: 2000,
  });
  const latest = new Map<string, { ingredient: string; baseUnit: string; supplier: string; unitCost: number; at: Date }>();
  for (const item of items) {
    const key = `${item.ingredientId}:${item.purchaseOrder.supplierId}`;
    if (latest.has(key)) continue;
    const subtotal = item.purchaseOrder.items.reduce((s, i) => s + Number(i.quantity) * Number(i.unitPrice), 0);
    latest.set(key, {
      ingredient: item.ingredient.name,
      baseUnit: item.ingredient.baseUnit,
      supplier: item.purchaseOrder.supplier.name,
      unitCost: round((Number(item.unitPrice) * landedRate(item.purchaseOrder, subtotal)) / Number(item.unitFactor), 6),
      at: item.purchaseOrder.orderDate,
    });
  }
  return [...latest.values()].sort((a, b) => a.ingredient.localeCompare(b.ingredient) || a.unitCost - b.unitCost);
}

const supplierSchema = z.object({
  id: optionalId,
  name: text.min(2, "Name the supplier.").max(80),
  company: optionalText, contactPerson: optionalText, phone: optionalText, whatsapp: optionalText,
  email: optionalText, country: optionalText, city: optionalText, address: optionalText, taxNumber: optionalText,
  bankTitle: optionalText, bankAccount: optionalText, notes: optionalText,
  paymentTermDays: z.coerce.number().int().min(0).max(365).default(0),
  leadTimeDays: z.coerce.number().int().min(0).max(365).default(1),
  openingBalance: money.default(0),
  isActive: z.boolean().default(true),
});

export const suppliersResource: Resource = {
  permission: "inventory.suppliers",
  read: async (actor) => {
    const [rows, prices] = await Promise.all([supplierBalances(actor.restaurantId), priceComparison(actor.restaurantId)]);
    return { rows, prices };
  },
  actions: {
    save: action("inventory.suppliers", supplierSchema, async (actor, { id: rowId, ...data }) => {
      const { restaurantId } = actor;
      if (rowId) await prisma.supplier.updateMany({ where: { id: rowId, restaurantId }, data });
      else await prisma.supplier.create({ data: { ...data, restaurantId } });
      await recordStaffActivitySafe(prisma, { restaurantId, userId: actor.userId, action: `Saved supplier ${data.name}`, entityType: "Inventory" });
    }),
    pay: action(
      "inventory.suppliers",
      z.object({ supplierId: id, purchaseOrderId: optionalId, amount: money.refine((v) => v > 0, "Enter an amount."), method: text.default("Cash"), reference: optionalText, note: optionalText, paidAt: optionalDate }),
      async (actor, input) => {
        const { restaurantId } = actor;
        const supplier = await prisma.supplier.findFirst({ where: { id: input.supplierId, restaurantId } });
        if (!supplier) throw new NotFoundError("Supplier not found.");
        if (input.purchaseOrderId) {
          const own = await prisma.purchaseOrder.findFirst({ where: { id: input.purchaseOrderId, restaurantId, supplierId: supplier.id } });
          if (!own) throw new NotFoundError("Purchase not found for this supplier.");
        }
        await prisma.supplierPayment.create({ data: { ...input, paidAt: input.paidAt ?? new Date(), restaurantId, userName: actor.name } });
        await recordStaffActivitySafe(prisma, { restaurantId, userId: actor.userId, action: `Recorded a payment to ${supplier.name}`, entityType: "Inventory" });
      }
    ),
  },
};

export const purchaseSchema = z.object({
  id: optionalId,
  supplierId: id,
  orderDate: optionalDate,
  expectedAt: optionalDate,
  invoiceNumber: optionalText,
  invoiceUrl: imageUrl,
  discount: money.default(0),
  tax: money.default(0),
  transport: money.default(0),
  otherCharges: money.default(0),
  notes: optionalText,
  items: z.array(z.object({ ingredientId: id, quantity: positive, unit: z.enum(UNITS as [string, ...string[]]), unitPrice: money })).min(1, "Add at least one item.").max(100),
  /** "Record Purchase": goods are already here, so approve and receive at once. */
  receiveNow: z.boolean().default(false),
});

type Buyer = Pick<Actor, "restaurantId" | "userId" | "name">;

async function savePurchase(actor: Actor, input: z.infer<typeof purchaseSchema>) {
  if (input.receiveNow) assertCan(actor, "inventory.approve");
  const saved = await inTransaction((tx) => writePurchase(tx, actor, input));
  if (input.receiveNow) await refreshAvailability(actor.restaurantId);
  return saved;
}

/** Saves one purchase. An order that somebody with the right to approve puts together does not wait for approval again. */
export async function writePurchase(tx: Db, actor: Buyer, input: z.infer<typeof purchaseSchema>, approved = false) {
  const { restaurantId } = actor;
  const { id: rowId, items, receiveNow, ...fields } = input;
  const supplier = await tx.supplier.findFirst({ where: { id: input.supplierId, restaurantId } });
  if (!supplier) throw new NotFoundError("Supplier not found.");
  const ingredients = await lockIngredients(tx, restaurantId, items.map((i) => i.ingredientId));
  const lines = items.map((line) => {
    const item = ingredients.get(line.ingredientId)!;
    return { ...line, unitFactor: unitFactor(line.unit, item.baseUnit, item.packSizes as unknown as PackSize[]) };
  });
  const subtotal = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const orderDate = fields.orderDate ?? new Date();
  const data = {
    ...fields,
    orderDate,
    dueAt: new Date(orderDate.getTime() + supplier.paymentTermDays * 86_400_000),
    total: round(subtotal + fields.tax + fields.transport + fields.otherCharges - fields.discount, 2),
    status: receiveNow || approved ? ("APPROVED" as const) : ("DRAFT" as const),
    ...(receiveNow || approved ? { approvedBy: actor.name } : {}),
  };
  if (rowId) {
    const changed = await tx.purchaseOrder.updateMany({ where: { id: rowId, restaurantId, status: "DRAFT" }, data });
    if (!changed.count) throw new ConflictError("Only a draft can be edited.");
    await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: rowId } });
    await tx.purchaseOrderItem.createMany({ data: lines.map((l) => ({ ...l, purchaseOrderId: rowId })) });
    if (receiveNow) await receiveAll(tx, actor, rowId);
    return { id: rowId };
  }
  // Counting under a restaurant lock keeps order numbers unique.
  await tx.$queryRaw`SELECT "id" FROM "Restaurant" WHERE "id" = ${restaurantId} FOR UPDATE`;
  const count = await tx.purchaseOrder.count({ where: { restaurantId } });
  const created = await tx.purchaseOrder.create({
    data: { ...data, restaurantId, number: `PO-${String(count + 1).padStart(5, "0")}`, createdBy: actor.name, items: { create: lines } },
    select: { id: true },
  });
  // In the same transaction, so a purchase is never saved without its goods.
  if (receiveNow) await receiveAll(tx, actor, created.id);
  return created;
}

async function receiveAll(tx: Db, actor: Buyer, purchaseId: string) {
  const rows = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: purchaseId } });
  await receiveIn(tx, actor, { id: purchaseId, invoiceNumber: null, invoiceUrl: null, items: rows.map((r) => ({ itemId: r.id, received: Number(r.quantity), rejected: 0, batchNumber: null, manufacturedAt: null, expiresAt: null, locationId: null })) });
}

async function findPurchase(tx: Db, restaurantId: string, purchaseId: string) {
  await tx.$queryRaw`SELECT "id" FROM "PurchaseOrder" WHERE "id" = ${purchaseId} FOR UPDATE`;
  const purchase = await tx.purchaseOrder.findFirst({ where: { id: purchaseId, restaurantId }, include: purchaseInclude });
  if (!purchase) throw new NotFoundError("Purchase not found.");
  return purchase;
}

const receiveSchema = z.object({
  id,
  invoiceNumber: optionalText,
  invoiceUrl: imageUrl,
  items: z.array(z.object({
    itemId: id, received: quantity, rejected: quantity.default(0), batchNumber: optionalText,
    manufacturedAt: optionalDate, expiresAt: optionalDate, locationId: optionalId,
  })).min(1),
});

async function receiveGoods(actor: Actor, input: z.infer<typeof receiveSchema>) {
  await inTransaction((tx) => receiveIn(tx, actor, input));
  await refreshAvailability(actor.restaurantId);
}

async function receiveIn(tx: Db, actor: Buyer, input: z.infer<typeof receiveSchema>) {
  const { restaurantId } = actor;
  const purchase = await findPurchase(tx, restaurantId, input.id);
  if (!RECEIVABLE.includes(purchase.status)) throw new ConflictError("This purchase is not waiting for goods.");
  const subtotal = purchase.items.reduce((s, i) => s + Number(i.quantity) * Number(i.unitPrice), 0);
  const rate = landedRate(purchase, subtotal);
  const ingredients = await lockIngredients(tx, restaurantId, purchase.items.map((i) => i.ingredientId));
  for (const entry of input.items) {
    const line = purchase.items.find((i) => i.id === entry.itemId);
    if (!line) throw new NotFoundError("Purchase line not found.");
    if (entry.received + Number(line.received) > Number(line.quantity) + 1e-6) {
      throw new ConflictError(`${line.ingredient.name}: more than was ordered.`);
    }
    await tx.purchaseOrderItem.update({
      where: { id: line.id },
      data: { received: { increment: entry.received }, rejected: { increment: entry.rejected } },
    });
    if (!entry.received) continue;
    const factor = Number(line.unitFactor);
    if (entry.locationId && !(await tx.storageLocation.findFirst({ where: { id: entry.locationId, restaurantId } }))) {
      throw new NotFoundError("Storage location not found.");
    }
    await receiveStock(tx, ingredients.get(line.ingredientId)!, {
      type: "PURCHASE", quantity: round(entry.received * factor), unitCost: round((Number(line.unitPrice) * rate) / factor, 6),
      batchNumber: entry.batchNumber, manufacturedAt: entry.manufacturedAt, expiresAt: entry.expiresAt,
      locationId: entry.locationId, supplierId: purchase.supplierId, purchaseItemId: line.id,
      purchaseOrderId: purchase.id, reason: purchase.number, userName: actor.name,
    });
  }
  const lines = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: purchase.id } });
  const complete = lines.every((l) => Number(l.received) >= Number(l.quantity));
  await tx.purchaseOrder.update({
    where: { id: purchase.id },
    data: {
      status: complete ? "RECEIVED" : "PARTIALLY_RECEIVED",
      ...(input.invoiceNumber ? { invoiceNumber: input.invoiceNumber } : {}),
      ...(input.invoiceUrl ? { invoiceUrl: input.invoiceUrl } : {}),
    },
  });
  await recordStaffActivitySafe(tx, { restaurantId, userId: actor.userId, action: `Received goods for ${purchase.number}`, entityType: "Inventory" });
}

const MOVES: Record<string, { from: PurchaseStatus[]; to: PurchaseStatus; approval?: boolean }> = {
  submit: { from: ["DRAFT"], to: "AWAITING_APPROVAL" },
  approve: { from: ["DRAFT", "AWAITING_APPROVAL"], to: "APPROVED", approval: true },
  order: { from: ["APPROVED"], to: "ORDERED" },
  cancel: { from: ["DRAFT", "AWAITING_APPROVAL", "APPROVED", "ORDERED"], to: "CANCELLED" },
  close: { from: ["PARTIALLY_RECEIVED", "RECEIVED"], to: "CLOSED" },
};

export const purchasesResource: Resource = {
  permission: "inventory.purchase",
  read: async (actor) => {
    const { restaurantId } = actor;
    const [rows, suppliers, ingredients, locations] = await Promise.all([
      prisma.purchaseOrder.findMany({ where: { restaurantId }, include: purchaseInclude, orderBy: { orderDate: "desc" }, take: 300 }),
      prisma.supplier.findMany({ where: { restaurantId, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      ingredientRows(restaurantId, seesCosts(actor)),
      prisma.storageLocation.findMany({ where: { restaurantId, isActive: true } }),
    ]);
    return {
      suppliers,
      locations,
      ingredients: ingredients.filter((i) => i.isActive),
      rows: rows.map((p) => ({
        id: p.id, number: p.number, status: p.status, supplierId: p.supplierId, supplier: p.supplier.name,
        orderDate: p.orderDate, expectedAt: p.expectedAt, dueAt: p.dueAt, invoiceNumber: p.invoiceNumber, invoiceUrl: p.invoiceUrl,
        discount: Number(p.discount), tax: Number(p.tax), transport: Number(p.transport), otherCharges: Number(p.otherCharges),
        notes: p.notes, createdBy: p.createdBy, approvedBy: p.approvedBy, ...totalsOf(p),
        items: p.items.map((i) => ({
          id: i.id, ingredientId: i.ingredientId, ingredient: i.ingredient.name, quantity: Number(i.quantity), unit: i.unit,
          unitPrice: Number(i.unitPrice), received: Number(i.received), rejected: Number(i.rejected), returned: Number(i.returned),
        })),
      })),
    };
  },
  actions: {
    save: action("inventory.purchase", purchaseSchema, savePurchase),
    receive: action("inventory.purchase", receiveSchema, receiveGoods),
    move: action("inventory.purchase", z.object({ id, move: z.enum(["submit", "approve", "order", "cancel", "close"]) }), async (actor, input) => {
      const move = MOVES[input.move];
      if (move.approval) assertCan(actor, "inventory.approve");
      const changed = await prisma.purchaseOrder.updateMany({
        where: { id: input.id, restaurantId: actor.restaurantId, status: { in: move.from } },
        data: { status: move.to, ...(move.approval ? { approvedBy: actor.name } : {}) },
      });
      if (!changed.count) throw new ConflictError("The purchase has moved on. Refresh and try again.");
      await recordStaffActivitySafe(prisma, { restaurantId: actor.restaurantId, userId: actor.userId, action: `Purchase ${move.to.toLowerCase()}`, entityType: "Inventory" });
    }),
    returnGoods: action(
      "inventory.purchase",
      z.object({ id, itemId: id, quantity: positive, reason: text.min(3, "Say why it is going back.") }),
      async (actor, input) => {
        const { restaurantId } = actor;
        await inTransaction(async (tx) => {
          const purchase = await findPurchase(tx, restaurantId, input.id);
          const line = purchase.items.find((i) => i.id === input.itemId);
          if (!line || input.quantity > Number(line.received) - Number(line.returned)) {
            throw new ConflictError("Cannot return more than was received.");
          }
          const item = await lockIngredient(tx, restaurantId, line.ingredientId);
          const batches = await tx.ingredientBatch.findMany({ where: { purchaseItemId: line.id, remaining: { gt: 0 } } });
          let left = round(input.quantity * Number(line.unitFactor));
          if (batches.reduce((s, b) => s + Number(b.remaining), 0) < left) {
            throw new ConflictError("Some of that delivery has already been used.");
          }
          for (const batch of batches) {
            const amount = Math.min(left, Number(batch.remaining));
            if (amount <= 0) break;
            await consumeStock(tx, item, {
              type: "PURCHASE_RETURN", quantity: amount, batchId: batch.id, strict: true, reason: input.reason,
              purchaseOrderId: purchase.id, userName: actor.name,
            });
            left = round(left - amount);
          }
          const subtotal = purchase.items.reduce((s, i) => s + Number(i.quantity) * Number(i.unitPrice), 0);
          await tx.purchaseOrderItem.update({ where: { id: line.id }, data: { returned: { increment: input.quantity } } });
          await tx.supplierPayment.create({
            data: {
              restaurantId, supplierId: purchase.supplierId, purchaseOrderId: purchase.id, kind: "RETURN_CREDIT",
              amount: round(input.quantity * Number(line.unitPrice) * landedRate(purchase, subtotal), 2),
              note: input.reason, userName: actor.name,
            },
          });
        });
        await refreshAvailability(restaurantId);
      }
    ),
  },
};
