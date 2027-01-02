import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { allocate } from "@/lib/inventory/rules";
import { formatQuantity, round } from "@/lib/inventory/units";
import { isOperating } from "@/lib/organization/branch";
import {
  FINISHED, lotsBetween, mayStep, ON_THE_ROAD, onTheWay, statusAfterReceipt, stepsFor, TRANSFER_STATUSES, TRANSFER_STEPS, valueOfPart, type Lot, type TransferLine, type TransferStatus, type TransferStep,
} from "@/lib/organization/transfers";
import { prisma } from "@/lib/prisma";
import { refreshAvailability } from "@/services/inventory/availability.service";
import { consumeStock, levelsOf, lockIngredients, receiveStock, stockOf } from "@/services/inventory/stock.service";
import { shareIngredients } from "./catalogue.service";
import { id, lockOrganization, logOrganization, money, optionalDate, optionalText, orgAction, positive, quantity, text, type OrgActor, type OrgResource } from "./context";
import { nextNumber, recordEntries, tellBranch, type Entry } from "./shared";

type Db = Prisma.TransactionClient;
type Transfer = Prisma.StockTransferGetPayload<{ include: { items: true } }>;
type Item = Transfer["items"][number];

const TX = { timeout: 60_000, maxWait: 15_000 };
const HREF = "/dashboard/organization/transfers";

const numbers = (item: Item): TransferLine => ({
  dispatched: Number(item.dispatched), received: Number(item.received), damaged: Number(item.damaged), missing: Number(item.missing), returned: Number(item.returned), unitCost: Number(item.unitCost),
});
const settledOf = (l: TransferLine) => round(l.received + l.damaged + l.missing + l.returned);
const lotsOf = (item: Item) => item.lots as unknown as Lot[];
const date = (value: string | null) => (value ? new Date(value) : null);

const requestSchema = z.object({
  fromId: id, toId: id, reason: optionalText, notes: optionalText, neededBy: optionalDate,
  items: z.array(z.object({ ingredientId: id, quantity: positive, note: optionalText })).min(1, "Add at least one item.").max(100),
});

export async function requestTransfer(actor: OrgActor, input: z.infer<typeof requestSchema>, db?: Db) {
  if (input.fromId === input.toId) throw new ConflictError("Choose two different branches.");
  const [from, to] = [actor.at(input.fromId), actor.at(input.toId)];
  if (![input.fromId, input.toId].some((branch) => actor.permissionsAt(branch).includes("transfers.request"))) throw new ForbiddenError("You may not ask for stock between these branches.");
  for (const branch of [from, to]) if (!isOperating(branch.status)) throw new ConflictError(`${branch.name} is not open.`);
  const ids = input.items.map((i) => i.ingredientId);
  if (new Set(ids).size !== ids.length) throw new ConflictError("Each item can be listed once.");
  const work = async (tx: Db) => {
    await lockOrganization(tx, actor.organization.id);
    const ingredients = new Map((await tx.ingredient.findMany({ where: { id: { in: ids }, restaurantId: from.id, isActive: true } })).map((i) => [i.id, i]));
    if (ingredients.size !== ids.length) throw new NotFoundError("Ingredient not found.");
    const transfer = await tx.stockTransfer.create({
      data: {
        organizationId: actor.organization.id, number: await nextNumber(tx, "StockTransfer", actor.organization.id), fromId: from.id, toId: to.id, reason: input.reason, notes: input.notes, neededBy: input.neededBy, requestedById: actor.userId, requestedBy: actor.name,
        items: { create: input.items.map((line) => { const item = ingredients.get(line.ingredientId)!; return { fromIngredientId: item.id, name: item.name, sku: item.sku, unit: item.baseUnit, requested: line.quantity, note: line.note }; }) },
        events: { create: { action: "request", status: "REQUESTED", actorId: actor.userId, actorName: actor.name } },
      },
    });
    await logOrganization(tx, actor, { branchId: from.id, kind: "TRANSFER", action: `Asked ${from.name} to send stock to ${to.name}`, refId: transfer.id, details: { number: transfer.number } });
    await tellBranch(tx, from.id, { key: `transfer:${transfer.id}:request`, title: "Stock request", message: `${to.name} asks for ${input.items.length} ${input.items.length === 1 ? "item" : "items"} (${transfer.number}).`, href: HREF });
    return { id: transfer.id, number: transfer.number };
  };
  return db ? work(db) : prisma.$transaction(work, TX);
}

interface StepResult { status: TransferStatus; data?: Prisma.StockTransferUncheckedUpdateInput; details?: Prisma.InputJsonValue; entries?: Entry[]; stockChanged?: string[] }
interface StepContext { tx: Db; actor: OrgActor; transfer: Transfer; eventId: string; now: Date }

/** Takes one step. The transfer is locked, so two people can never take the same step twice. */
async function take(actor: OrgActor, transferId: string, step: TransferStep, requestKey: string | null | undefined, note: string | null | undefined, work: (context: StepContext) => Promise<StepResult>) {
  const changed = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "StockTransfer" WHERE "id" = ${transferId} FOR UPDATE`;
    const transfer = await tx.stockTransfer.findFirst({ where: { id: transferId, organizationId: actor.organization.id }, include: { items: { orderBy: { id: "asc" } } } });
    if (!transfer) throw new NotFoundError("Transfer not found.");
    const at = { from: actor.permissionsAt(transfer.fromId), to: actor.permissionsAt(transfer.toId) };
    if (!at.from.length && !at.to.length) throw new NotFoundError("Transfer not found.");
    if (requestKey && (await tx.stockTransferEvent.findUnique({ where: { transferId_requestKey: { transferId, requestKey } } }))) return [];
    const rule = TRANSFER_STEPS[step];
    if (!(rule.from as readonly string[]).includes(transfer.status)) throw new ConflictError(`This transfer is already ${TRANSFER_STATUSES[transfer.status as TransferStatus].label.toLowerCase()}. Refresh to see it.`);
    if (!mayStep(step, transfer.status, at)) throw new ForbiddenError();
    const event = await tx.stockTransferEvent.create({ data: { transferId, requestKey, action: step, status: transfer.status, note, actorId: actor.userId, actorName: actor.name } });
    const result = await work({ tx, actor, transfer, eventId: event.id, now: new Date() });
    await tx.stockTransfer.update({ where: { id: transferId }, data: { ...result.data, status: result.status } });
    await tx.stockTransferEvent.update({ where: { id: event.id }, data: { status: result.status, details: result.details } });
    if (result.entries) await recordEntries(tx, transfer, actor.name, result.entries);
    await logOrganization(tx, actor, { branchId: ["receive", "complete"].includes(step) ? transfer.toId : transfer.fromId, kind: "TRANSFER", action: `${TRANSFER_STEPS[step].label}: ${transfer.number}`, refId: transfer.id, details: { status: result.status, note: note ?? null } });
    const other = step === "receive" ? transfer.fromId : transfer.toId;
    if (step !== "pick" && step !== "complete") {
      await tellBranch(tx, other, { key: `transfer:${transfer.id}:${event.id}`, title: `Stock transfer ${transfer.number}`, message: TRANSFER_STATUSES[result.status].label, href: HREF, severity: result.status === "DISPUTED" ? "urgent" : "success" });
    }
    return result.stockChanged ?? [];
  }, TX);
  for (const branchId of new Set(changed)) await refreshAvailability(branchId);
}

/** Approved goods are set aside, so the branch does not promise them to its own guests as well. */
async function reserve(tx: Db, transfer: Transfer, change: Map<string, number>) {
  const ingredients = await lockIngredients(tx, transfer.fromId, [...change.keys()]);
  for (const [ingredientId, by] of change) {
    const item = ingredients.get(ingredientId)!;
    if (by > 0) {
      const { usable } = await stockOf(tx, ingredientId);
      const free = round(usable - Number(item.reserved));
      if (by > free) throw new ConflictError(`Not enough ${item.name}: ${formatQuantity(by, item.baseUnit)} asked, ${formatQuantity(Math.max(0, free), item.baseUnit)} free.`);
    }
    const reserved = Math.max(0, round(Number(item.reserved) + by));
    await tx.ingredient.update({ where: { id: ingredientId }, data: { reserved } });
    item.reserved = new Prisma.Decimal(reserved);
  }
  return ingredients;
}
const release = (transfer: Transfer) => new Map(transfer.items.filter((i) => Number(i.approved) > 0).map((i) => [i.fromIngredientId, -Number(i.approved)]));

const perItem = <T extends { itemId: string }>(transfer: Transfer, rows: T[]) => {
  const byId = new Map(rows.map((r) => [r.itemId, r]));
  if (byId.size !== rows.length || rows.some((r) => !transfer.items.some((i) => i.id === r.itemId))) throw new NotFoundError("Transfer line not found.");
  return byId;
};

/** Puts a part of what was sent into the stock of a branch, lot by lot, at the cost it left with. */
async function unload({ tx, actor, transfer }: StepContext, branchId: string, parts: { item: Item; quantity: number; ingredientId: string }[], reason: string) {
  const ingredients = await lockIngredients(tx, branchId, parts.map((p) => p.ingredientId));
  let value = 0;
  for (const { item, quantity: amount, ingredientId } of parts) {
    const line = numbers(item);
    for (const lot of lotsBetween(lotsOf(item), settledOf(line), amount)) {
      await receiveStock(tx, ingredients.get(ingredientId)!, {
        type: "TRANSFER", quantity: lot.quantity, unitCost: line.unitCost, batchNumber: lot.batchNumber ?? transfer.number, expiresAt: date(lot.expiresAt), manufacturedAt: date(lot.manufacturedAt), reason, userName: actor.name,
      });
    }
    value += valueOfPart(line.unitCost, settledOf(line), amount);
  }
  return round(value, 2);
}

const keyed = { id, requestKey: z.string().min(8).max(80).nullish(), note: optionalText };

const approveSchema = z.object({ ...keyed, expectedAt: optionalDate, items: z.array(z.object({ itemId: id, quantity })).min(1) });
const approve = (actor: OrgActor, input: z.infer<typeof approveSchema>) => take(actor, input.id, "approve", input.requestKey, input.note, async ({ tx, transfer, now }) => {
  if (actor.organization.settings.transfers.separateApproval && transfer.requestedById === actor.userId) throw new ForbiddenError("Somebody else has to approve your own request.");
  const rows = perItem(transfer, input.items);
  const change = new Map<string, number>();
  for (const item of transfer.items) {
    const amount = rows.get(item.id)?.quantity ?? 0;
    if (amount > Number(item.requested)) throw new ConflictError(`${item.name}: more than was asked for.`);
    await tx.stockTransferItem.update({ where: { id: item.id }, data: { approved: amount } });
    if (amount) change.set(item.fromIngredientId, amount);
  }
  if (!change.size) throw new ConflictError("Approve at least one item, or reject the request.");
  await reserve(tx, transfer, change);
  return { status: "APPROVED", data: { approvedById: actor.userId, approvedBy: actor.name, approvedAt: now, expectedAt: input.expectedAt }, stockChanged: [transfer.fromId] };
});

const simpleSchema = z.object(keyed);
/** Goods that will not arrive after all: the purchase request they were meant for waits for another answer. */
async function reopenRequests(tx: Db, transferId: string) {
  await tx.purchaseRequest.updateMany({ where: { transferId, purchaseOrderId: null }, data: { transferId: null, status: "APPROVED" } });
  await tx.purchaseRequest.updateMany({ where: { transferId }, data: { transferId: null, status: "ORDERED" } });
}
const stop = (step: "reject" | "cancel", status: TransferStatus) => (actor: OrgActor, input: z.infer<typeof simpleSchema>) => take(actor, input.id, step, input.requestKey, input.note, async ({ tx, transfer }) => {
  await reserve(tx, transfer, release(transfer));
  await reopenRequests(tx, transfer.id);
  return { status, stockChanged: [transfer.fromId] };
});

const dispatchSchema = z.object({ ...keyed, driver: optionalText, vehicle: optionalText, transportCost: money.default(0), expectedAt: optionalDate, items: z.array(z.object({ itemId: id, quantity })).min(1) });
const dispatch = (actor: OrgActor, input: z.infer<typeof dispatchSchema>) => take(actor, input.id, "dispatch", input.requestKey, input.note, async ({ tx, transfer, eventId, now }) => {
  const rows = perItem(transfer, input.items);
  const ingredients = await reserve(tx, transfer, release(transfer));
  let value = 0;
  for (const item of transfer.items) {
    const amount = rows.get(item.id)?.quantity ?? 0;
    if (amount > Number(item.approved)) throw new ConflictError(`${item.name}: more than was approved.`);
    if (!amount) continue;
    const ingredient = ingredients.get(item.fromIngredientId)!;
    const { batches } = await stockOf(tx, ingredient.id);
    const { picks } = allocate(batches.map((b) => ({ ...b, remaining: Number(b.remaining) })), amount, now);
    const unitCost = Number(ingredient.averageCost);
    await consumeStock(tx, ingredient, { type: "TRANSFER", quantity: amount, strict: true, reason: `${transfer.number} to another branch`, userName: actor.name });
    const lots: Lot[] = picks.map((pick) => {
      const batch = batches.find((b) => b.id === pick.id)!;
      return { batchNumber: batch.batchNumber, expiresAt: batch.expiresAt?.toISOString() ?? null, manufacturedAt: batch.manufacturedAt?.toISOString() ?? null, quantity: pick.quantity };
    });
    await tx.stockTransferItem.update({ where: { id: item.id }, data: { dispatched: amount, unitCost, lots: lots as unknown as Prisma.InputJsonValue } });
    value += valueOfPart(unitCost, 0, amount);
  }
  if (!transfer.items.some((i) => (rows.get(i.id)?.quantity ?? 0) > 0)) throw new ConflictError("Send at least one item.");
  return {
    status: "DISPATCHED", stockChanged: [transfer.fromId],
    data: { dispatchedById: actor.userId, dispatchedBy: actor.name, dispatchedAt: now, driver: input.driver, vehicle: input.vehicle, transportCost: input.transportCost, ...(input.expectedAt && { expectedAt: input.expectedAt }) },
    entries: [{ restaurantId: transfer.fromId, counterpartId: transfer.toId, kind: "STOCK_OUT", key: `${eventId}:out`, value: round(value, 2) }],
  };
});

const receiveSchema = z.object({ ...keyed, items: z.array(z.object({ itemId: id, received: quantity, damaged: quantity.default(0), missing: quantity.default(0), note: optionalText })).min(1) });
const receive = (actor: OrgActor, input: z.infer<typeof receiveSchema>) => take(actor, input.id, "receive", input.requestKey, input.note, async (context) => {
  const { tx, transfer, eventId, now } = context;
  const rows = perItem(transfer, input.items);
  const reported = transfer.items.map((item) => ({ item, line: numbers(item), row: rows.get(item.id) })).filter((r) => r.row && r.row.received + r.row.damaged + r.row.missing > 0);
  if (!reported.length) throw new ConflictError("Enter what arrived.");
  for (const { item, line, row } of reported) {
    if (round(row!.received + row!.damaged + row!.missing) > onTheWay(line)) throw new ConflictError(`${item.name}: only ${formatQuantity(onTheWay(line), item.unit as "g")} is still on the way. Report extra goods as a new transfer.`);
  }
  await tx.$queryRaw`SELECT "restaurantId" FROM "Branch" WHERE "restaurantId" = ${transfer.toId} FOR UPDATE`;
  const arriving = reported.filter((r) => r.row!.received > 0);
  const targets = await shareIngredients(tx, transfer.organizationId, transfer.fromId, transfer.toId, arriving.map((r) => r.item.fromIngredientId));
  const value = await unload(context, transfer.toId, arriving.map(({ item, row }) => ({ item, quantity: row!.received, ingredientId: targets.get(item.fromIngredientId)! })), `${transfer.number} from another branch`);
  for (const { item, row } of reported) {
    await tx.stockTransferItem.update({
      where: { id: item.id },
      data: { received: { increment: row!.received }, damaged: { increment: row!.damaged }, missing: { increment: row!.missing }, ...(row!.note && { note: row!.note }), ...(targets.has(item.fromIngredientId) && { toIngredientId: targets.get(item.fromIngredientId) }) },
    });
  }
  const after = (await tx.stockTransferItem.findMany({ where: { transferId: transfer.id } })).map(numbers);
  return {
    status: statusAfterReceipt(after), stockChanged: [transfer.toId],
    data: { receivedBy: actor.name, receivedAt: now },
    details: reported.map(({ item, row }) => ({ name: item.name, unit: item.unit, received: row!.received, damaged: row!.damaged, missing: row!.missing })),
    entries: [{ restaurantId: transfer.toId, counterpartId: transfer.fromId, kind: "STOCK_IN", key: `${eventId}:in`, value }],
  };
});

const takeBack = (actor: OrgActor, input: z.infer<typeof simpleSchema>) => take(actor, input.id, "takeBack", input.requestKey, input.note, async (context) => {
  const { tx, transfer, eventId } = context;
  const back = transfer.items.map((item) => ({ item, quantity: onTheWay(numbers(item)), ingredientId: item.fromIngredientId })).filter((p) => p.quantity > 0);
  const value = await unload(context, transfer.fromId, back, `${transfer.number} came back`);
  for (const { item, quantity: amount } of back) await tx.stockTransferItem.update({ where: { id: item.id }, data: { returned: { increment: amount } } });
  const after = (await tx.stockTransferItem.findMany({ where: { transferId: transfer.id } })).map(numbers);
  const status = statusAfterReceipt(after);
  if (status === "RETURNED") await reopenRequests(tx, transfer.id);
  return {
    status, stockChanged: [transfer.fromId],
    details: back.map(({ item, quantity: amount }) => ({ name: item.name, unit: item.unit, returned: amount })),
    entries: [{ restaurantId: transfer.fromId, counterpartId: transfer.toId, kind: "STOCK_IN", key: `${eventId}:back`, value }],
  };
});

const settleSchema = z.object({
  ...keyed, note: text.min(3, "Say what was found out."),
  /** What became of the damaged and missing part of each line. */
  items: z.array(z.object({ itemId: id, arrived: quantity.default(0), returned: quantity.default(0), lossAt: z.enum(["from", "to"]) })).min(1),
});
/** Decides about every unit that is not where it should be: it turned up, went back, or is a loss of one of the two branches. */
const settle = (actor: OrgActor, input: z.infer<typeof settleSchema>) => take(actor, input.id, "settle", input.requestKey, input.note, async (context) => {
  const { tx, transfer, eventId } = context;
  const rows = perItem(transfer, input.items);
  const loss = { from: 0, to: 0 };
  const found: { item: Item; quantity: number }[] = [];
  const back: { item: Item; quantity: number }[] = [];
  const details: Prisma.InputJsonObject[] = [];
  const open = transfer.items.filter((item) => Number(item.damaged) + Number(item.missing) > 0);
  for (const item of open) {
    const row = rows.get(item.id);
    const line = numbers(item);
    const disputed = round(line.damaged + line.missing);
    if (!row) throw new ConflictError(`Decide about ${item.name} as well.`);
    const solved = round(row.arrived + row.returned);
    if (solved > disputed) throw new ConflictError(`${item.name}: only ${formatQuantity(disputed, item.unit as "g")} is open.`);
    if (row.arrived) found.push({ item, quantity: row.arrived });
    if (row.returned) back.push({ item, quantity: row.returned });
    const lost = round(disputed - solved);
    // Missing goods are the ones that turn up, so they are cleared before the damaged ones.
    const lostMissing = Math.min(lost, Math.max(0, round(line.missing - solved)));
    const settledBefore = round(line.received + line.returned);
    const parts = [row.arrived, row.returned, lost];
    const worth = parts.map((part, i) => valueOfPart(line.unitCost, round(settledBefore + parts.slice(0, i).reduce((s, p) => s + p, 0)), part));
    const bears = row.lossAt === "from" ? transfer.fromId : transfer.toId;
    if (lost && !actor.permissionsAt(bears).includes(TRANSFER_STEPS.settle.needs)) throw new ForbiddenError(`Only somebody who approves transfers of ${actor.branches.find((b) => b.id === bears)?.name ?? "that branch"} can accept its loss.`);
    loss[row.lossAt] += worth[2];
    details.push({ name: item.name, unit: item.unit, arrived: row.arrived, returned: row.returned, lost, lossAt: row.lossAt });
    await tx.stockTransferItem.update({ where: { id: item.id }, data: { received: { increment: row.arrived }, returned: { increment: row.returned }, missing: lostMissing, damaged: round(lost - lostMissing) } });
  }
  const targets = await shareIngredients(tx, transfer.organizationId, transfer.fromId, transfer.toId, found.map((f) => f.item.fromIngredientId));
  // The value was fixed when the goods left, so what is put back is worth the same.
  const undisputed = (item: Item): Item => ({ ...item, damaged: new Prisma.Decimal(0), missing: new Prisma.Decimal(0) });
  const arrivedValue = await unload(context, transfer.toId, found.map((f) => ({ ...f, item: undisputed(f.item), ingredientId: targets.get(f.item.fromIngredientId)! })), `${transfer.number}: found later`);
  const foundOf = (itemId: string) => found.find((f) => f.item.id === itemId)?.quantity ?? 0;
  const returnedValue = await unload(context, transfer.fromId, back.map((b) => ({ ...b, item: { ...undisputed(b.item), received: new Prisma.Decimal(round(Number(b.item.received) + foundOf(b.item.id))) }, ingredientId: b.item.fromIngredientId })), `${transfer.number}: sent back`);
  // Rounding never leaves a cent between the branches: the last part takes exactly what is still open.
  const booked = await tx.branchEntry.groupBy({ by: ["kind"], where: { refId: transfer.id }, _sum: { value: true } });
  const sent = (kind: string) => Number(booked.find((b) => b.kind === kind)?._sum.value ?? 0);
  const values = { found: arrivedValue, back: returnedValue, from: round(loss.from, 2), to: round(loss.to, 2) };
  const rest = round(sent("STOCK_OUT") - sent("STOCK_IN") - Object.values(values).reduce((s, v) => s + v, 0), 2);
  const last = (["to", "from", "found", "back"] as const).find((key) => values[key] > 0);
  if (last) values[last] = round(values[last] + rest, 2);
  return {
    status: "RECONCILED", stockChanged: [transfer.fromId, transfer.toId], details,
    entries: [
      { restaurantId: transfer.toId, counterpartId: transfer.fromId, kind: "STOCK_IN", key: `${eventId}:found`, value: values.found },
      { restaurantId: transfer.fromId, counterpartId: transfer.toId, kind: "STOCK_IN", key: `${eventId}:back`, value: values.back },
      { restaurantId: transfer.fromId, counterpartId: transfer.toId, kind: "STOCK_LOSS", key: `${eventId}:lossfrom`, value: values.from },
      { restaurantId: transfer.toId, counterpartId: transfer.fromId, kind: "STOCK_LOSS", key: `${eventId}:lossto`, value: values.to },
    ],
  };
});

const complete = (actor: OrgActor, input: z.infer<typeof simpleSchema>) => take(actor, input.id, "complete", input.requestKey, input.note, async ({ tx, transfer, now }) => {
  await tx.purchaseRequest.updateMany({ where: { transferId: transfer.id, status: { in: ["APPROVED", "ORDERED"] } }, data: { status: "FULFILLED" } });
  return { status: "COMPLETED", data: { completedBy: actor.name, completedAt: now } };
});

/** What a branch could send, without prices. */
async function sendable(actor: OrgActor, branchId: string) {
  const branch = actor.at(branchId);
  const rows = await prisma.ingredient.findMany({ where: { restaurantId: branch.id, isActive: true }, select: { id: true, name: true, sku: true, baseUnit: true, reserved: true, batches: { where: { remaining: { not: 0 } }, select: { remaining: true, expiresAt: true } } }, orderBy: { name: "asc" } });
  return rows.map(({ batches, reserved, ...i }) => ({ ...i, free: Math.max(0, round(levelsOf(batches).usable - Number(reserved))) }));
}

const MINE = ["transfers.request", "transfers.approve", "transfers.dispatch", "transfers.receive", "org.stock"] as const;

export const transfersResource = {
  any: [...MINE],
  read: async (actor, query) => {
    const stockOfBranch = query.get("stock");
    if (stockOfBranch) return { ingredients: await sendable(actor, stockOfBranch) };
    const mine = actor.where(...MINE).map((b) => b.id);
    const branchId = query.get("branch");
    const scope = branchId && mine.includes(branchId) ? [branchId] : mine;
    const status = query.get("status");
    const where: Prisma.StockTransferWhereInput = {
      organizationId: actor.organization.id, OR: [{ fromId: { in: scope } }, { toId: { in: scope } }],
      ...(status === "OPEN" ? { status: { notIn: FINISHED } } : status && status in TRANSFER_STATUSES ? { status } : {}),
    };
    const [rows, waiting, moving, disputed] = await Promise.all([
      prisma.stockTransfer.findMany({ where, include: { items: { orderBy: { name: "asc" } }, events: { orderBy: { createdAt: "asc" } } }, orderBy: { createdAt: "desc" }, take: 300 }),
      prisma.stockTransfer.count({ where: { ...where, status: "REQUESTED" } }),
      prisma.stockTransfer.count({ where: { ...where, status: { in: ON_THE_ROAD } } }),
      prisma.stockTransfer.count({ where: { ...where, status: "DISPUTED" } }),
    ]);
    const names = new Map(actor.branches.map((b) => [b.id, { name: b.name, code: b.code }]));
    return {
      counts: { waiting, moving, disputed },
      branches: actor.branches.filter((b) => isOperating(b.status)).map((b) => ({ id: b.id, name: b.name, code: b.code, kind: b.kind, mine: actor.permissionsAt(b.id).includes("transfers.request") })),
      rows: rows.map(({ items, events, ...t }) => {
        const at = { from: actor.permissionsAt(t.fromId), to: actor.permissionsAt(t.toId) };
        const costs = at.from.includes("org.stock") || at.to.includes("org.stock");
        return {
          id: t.id, number: t.number, status: t.status, from: names.get(t.fromId)!, to: names.get(t.toId)!, fromId: t.fromId, toId: t.toId, reason: t.reason, notes: t.notes, neededBy: t.neededBy, expectedAt: t.expectedAt, driver: t.driver, vehicle: t.vehicle, transportCost: Number(t.transportCost),
          requestedBy: t.requestedBy, approvedBy: t.approvedBy, dispatchedBy: t.dispatchedBy, receivedBy: t.receivedBy, completedBy: t.completedBy, createdAt: t.createdAt, approvedAt: t.approvedAt, dispatchedAt: t.dispatchedAt, receivedAt: t.receivedAt, completedAt: t.completedAt,
          value: costs ? round(items.reduce((s, i) => s + valueOfPart(Number(i.unitCost), 0, Number(i.dispatched)), 0), 2) : null,
          items: items.map((i) => ({ id: i.id, name: i.name, sku: i.sku, unit: i.unit, requested: Number(i.requested), approved: Number(i.approved), ...numbers(i), unitCost: costs ? Number(i.unitCost) : null, open: onTheWay(numbers(i)), lots: lotsOf(i), note: i.note })),
          events: events.map((e) => ({ id: e.id, action: e.action, status: e.status, note: e.note, details: e.details, by: e.actorName, at: e.createdAt })),
          steps: stepsFor(t.status, at),
        };
      }),
    };
  },
  actions: {
    request: orgAction(["transfers.request"], requestSchema, requestTransfer),
    approve: orgAction(["transfers.approve"], approveSchema, approve),
    reject: orgAction(["transfers.approve"], simpleSchema, stop("reject", "REJECTED")),
    cancel: orgAction(["transfers.request"], simpleSchema, stop("cancel", "CANCELLED")),
    pick: orgAction(["transfers.dispatch"], simpleSchema, (actor, input) => take(actor, input.id, "pick", input.requestKey, input.note, async () => ({ status: "PICKING" }))),
    dispatch: orgAction(["transfers.dispatch"], dispatchSchema, dispatch),
    depart: orgAction(["transfers.dispatch"], simpleSchema, (actor, input) => take(actor, input.id, "depart", input.requestKey, input.note, async () => ({ status: "IN_TRANSIT" }))),
    receive: orgAction(["transfers.receive"], receiveSchema, receive),
    takeBack: orgAction(["transfers.receive"], simpleSchema, takeBack),
    settle: orgAction(["transfers.approve"], settleSchema, settle),
    complete: orgAction(["transfers.receive"], simpleSchema, complete),
  },
} satisfies OrgResource;
