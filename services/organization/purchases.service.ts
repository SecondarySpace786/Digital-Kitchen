import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { roundMoney, sumMoney } from "@/lib/finance/money";
import { formatQuantity, round } from "@/lib/inventory/units";
import { isOperating } from "@/lib/organization/branch";
import { combine, REQUEST_STATUSES, shareLeft, type RequestStatus } from "@/lib/organization/purchases";
import { groupStock } from "@/lib/organization/stock";
import { prisma } from "@/lib/prisma";
import { purchaseSchema, writePurchase } from "@/services/inventory/purchasing.service";
import { shareIngredients } from "./catalogue.service";
import { id, lockOrganization, logOrganization, money, optionalDate, optionalText, orgAction, positive, quantity, type OrgActor, type OrgResource } from "./context";
import { ingredientLinks, stockLines } from "./stock.service";
import { nextNumber, tellBranch } from "./shared";
import { owedToSuppliers } from "./sheets/shared";
import { requestTransfer } from "./transfers.service";

type Db = Prisma.TransactionClient;
const TX = { timeout: 60_000, maxWait: 15_000 };
const HREF = "/dashboard/organization/warehouse/purchases";
const LARGE: Record<string, { unit: string; factor: number }> = { g: { unit: "kg", factor: 1000 }, ml: { unit: "L", factor: 1000 }, pc: { unit: "pc", factor: 1 } };

const requestSchema = z.object({
  branchId: id, neededBy: optionalDate, note: optionalText,
  items: z.array(z.object({ ingredientId: id, quantity: positive })).min(1, "Add at least one item.").max(100),
});

async function request(actor: OrgActor, input: z.infer<typeof requestSchema>) {
  const branch = actor.at(input.branchId, "purchases.request");
  if (!isOperating(branch.status)) throw new ConflictError(`${branch.name} is not open.`);
  const ids = input.items.map((i) => i.ingredientId);
  if (new Set(ids).size !== ids.length) throw new ConflictError("Each item can be listed once.");
  return prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const ingredients = new Map((await tx.ingredient.findMany({ where: { id: { in: ids }, restaurantId: branch.id, isActive: true } })).map((i) => [i.id, i]));
    if (ingredients.size !== ids.length) throw new NotFoundError("Ingredient not found.");
    const created = await tx.purchaseRequest.create({
      data: {
        organizationId: actor.organization.id, restaurantId: branch.id, number: await nextNumber(tx, "PurchaseRequest", actor.organization.id), neededBy: input.neededBy, note: input.note, requestedById: actor.userId, requestedBy: actor.name,
        items: { create: input.items.map((line) => { const item = ingredients.get(line.ingredientId)!; return { ingredientId: item.id, name: item.name, sku: item.sku, unit: item.baseUnit, quantity: line.quantity }; }) },
      },
    });
    await logOrganization(tx, actor, { branchId: branch.id, kind: "PURCHASE", action: `Asked to buy for ${branch.name}`, refId: created.id, details: { number: created.number } });
    return { id: created.id, number: created.number };
  }, TX);
}

/** Requests of this organization, locked so that no two people can decide about the same one. */
async function lockRequests(tx: Db, actor: OrgActor, ids: string[], status: RequestStatus[], permission: "purchases.approve" | "purchases.request" = "purchases.approve") {
  await tx.$queryRaw`SELECT "id" FROM "PurchaseRequest" WHERE "id" = ANY(${ids}::text[]) ORDER BY "id" FOR UPDATE`;
  const rows = await tx.purchaseRequest.findMany({ where: { id: { in: ids }, organizationId: actor.organization.id }, include: { items: { orderBy: { id: "asc" } } }, orderBy: { createdAt: "asc" } });
  if (rows.length !== new Set(ids).size) throw new NotFoundError("Purchase request not found.");
  for (const row of rows) {
    actor.at(row.restaurantId, permission);
    if (!status.includes(row.status as RequestStatus)) throw new ConflictError(`${row.number} is ${REQUEST_STATUSES[row.status as RequestStatus].label.toLowerCase()}. Refresh to see it.`);
  }
  return rows;
}

const decideSchema = z.object({ id, approve: z.boolean(), note: optionalText, items: z.array(z.object({ itemId: id, quantity })).max(100).default([]) });

async function decide(actor: OrgActor, input: z.infer<typeof decideSchema>) {
  await prisma.$transaction(async (tx) => {
    const [row] = await lockRequests(tx, actor, [input.id], ["PENDING"]);
    if (input.approve && actor.organization.settings.transfers.separateApproval && row.requestedById === actor.userId) throw new ForbiddenError("Somebody else has to approve your own request.");
    const amounts = row.items.map((item) => ({ item, approved: input.items.find((i) => i.itemId === item.id)?.quantity ?? Number(item.quantity) }));
    if (input.approve && !amounts.some((a) => a.approved > 0)) throw new ConflictError("Approve at least one item, or reject the request.");
    await tx.purchaseRequest.update({ where: { id: row.id }, data: { status: input.approve ? "APPROVED" : "REJECTED", decidedBy: actor.name, decidedAt: new Date(), decisionNote: input.note } });
    if (input.approve) for (const { item, approved } of amounts) await tx.purchaseRequestItem.update({ where: { id: item.id }, data: { approved } });
    await logOrganization(tx, actor, { branchId: row.restaurantId, kind: "PURCHASE", action: `${input.approve ? "Approved" : "Rejected"} ${row.number}`, refId: row.id, details: { items: amounts.map((a) => ({ name: a.item.name, asked: Number(a.item.quantity), approved: input.approve ? a.approved : 0, unit: a.item.unit })) } });
    await tellBranch(tx, row.restaurantId, { key: `purchase:${row.id}:${input.approve}`, title: `Purchase request ${row.number}`, message: input.approve ? "Head office approved it." : `Head office rejected it. ${input.note ?? ""}`.trim(), href: HREF, severity: input.approve ? "success" : "warning" });
  }, TX);
}

/** The branch takes back what nobody has ordered yet. */
async function cancel(actor: OrgActor, input: { id: string }) {
  await prisma.$transaction(async (tx) => {
    const [row] = await lockRequests(tx, actor, [input.id], ["PENDING", "APPROVED"], "purchases.request");
    await tx.purchaseRequest.update({ where: { id: row.id }, data: { status: "CANCELLED" } });
    await logOrganization(tx, actor, { branchId: row.restaurantId, kind: "PURCHASE", action: `Cancelled ${row.number}`, refId: row.id });
  }, TX);
}

type Locked = Awaited<ReturnType<typeof lockRequests>>;

/** The requested ingredients as the buyer knows them, added up over all branches. */
async function combined(tx: Db, actor: OrgActor, requests: Locked, buyerId: string) {
  const wanted = [];
  for (const row of requests) {
    const items = row.items.filter((i) => Number(i.approved) > 0);
    const there = row.restaurantId === buyerId ? null : await shareIngredients(tx, actor.organization.id, row.restaurantId, buyerId, items.map((i) => i.ingredientId));
    for (const item of items) {
      const ingredientId = there ? there.get(item.ingredientId) : item.ingredientId;
      if (!ingredientId) throw new NotFoundError(`${item.name} no longer exists in the branch that asked for it.`);
      wanted.push({ requestId: row.id, itemId: item.id, branchId: row.restaurantId, ingredientId, quantity: Number(item.approved) });
    }
  }
  return combine(wanted);
}

const orderSchema = z.object({
  requestIds: z.array(id).min(1, "Choose at least one request.").max(100), buyerId: id, supplierId: id, expectedAt: optionalDate, notes: optionalText, transport: money.default(0), tax: money.default(0), discount: money.default(0),
  /** Price per kilogram, litre or piece. */
  prices: z.array(z.object({ itemId: id, price: money })).max(1000).default([]),
});

async function order(actor: OrgActor, input: z.infer<typeof orderSchema>) {
  const buyer = actor.at(input.buyerId, "purchases.approve");
  return prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const requests = await lockRequests(tx, actor, input.requestIds, ["APPROVED"]);
    const lines = await combined(tx, actor, requests, buyer.id);
    const units = new Map((await tx.ingredient.findMany({ where: { id: { in: lines.map((l) => l.ingredientId) } }, select: { id: true, name: true, baseUnit: true } })).map((i) => [i.id, i]));
    const nameOf = new Map(actor.branches.map((b) => [b.id, b.name]));
    const instructions = lines.map((l) => `${units.get(l.ingredientId)!.name}: ${l.parts.map((p) => `${nameOf.get(p.branchId)} ${formatQuantity(p.quantity, units.get(l.ingredientId)!.baseUnit)}`).join(", ")}`);
    const purchase = await writePurchase(tx, { restaurantId: buyer.id, userId: actor.userId, name: actor.name }, purchaseSchema.parse({
      supplierId: input.supplierId, expectedAt: input.expectedAt?.toISOString().slice(0, 10), notes: [input.notes, "For:", ...instructions].filter(Boolean).join("\n").slice(0, 500), transport: input.transport, tax: input.tax, discount: input.discount,
      items: lines.map((l) => {
        const { unit, factor } = LARGE[units.get(l.ingredientId)!.baseUnit];
        // Rounded up, so that every share can be handed on.
        return { ingredientId: l.ingredientId, quantity: Math.ceil(round(l.quantity / factor, 6) * 1000) / 1000, unit, unitPrice: input.prices.find((p) => l.parts.some((part) => part.itemId === p.itemId))?.price ?? 0 };
      }),
    }), true);
    const saved = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: purchase.id }, include: { items: true } });
    for (const line of lines) await tx.purchaseRequestItem.updateMany({ where: { id: { in: line.parts.map((p) => p.itemId) } }, data: { purchaseOrderItemId: saved.items.find((i) => i.ingredientId === line.ingredientId)!.id } });
    await tx.purchaseRequest.updateMany({ where: { id: { in: requests.map((r) => r.id) } }, data: { status: "ORDERED", purchaseOrderId: saved.id, buyerId: buyer.id } });
    await logOrganization(tx, actor, ...requests.map((r) => ({ branchId: r.restaurantId, kind: "PURCHASE", action: `Ordered ${r.number} with ${saved.number}`, refId: r.id, details: { order: saved.number, buyer: buyer.name } })));
    return { id: saved.id, number: saved.number, lines: lines.map((l) => ({ name: units.get(l.ingredientId)!.name, unit: units.get(l.ingredientId)!.baseUnit, quantity: l.quantity, parts: l.parts })) };
  }, TX);
}

/** Hands a branch its share of a delivery. The goods travel as a normal stock transfer, so they are counted in one place at a time. */
async function distribute(actor: OrgActor, input: { id: string }) {
  return prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const [row] = await lockRequests(tx, actor, [input.id], ["ORDERED"]);
    const items = row.items.filter((i) => Number(i.approved) > 0);
    const purchase = row.purchaseOrderId ? await tx.purchaseOrder.findUnique({ where: { id: row.purchaseOrderId }, select: { status: true } }) : null;
    const lines = new Map((await tx.purchaseOrderItem.findMany({ where: { id: { in: items.flatMap((i) => i.purchaseOrderItemId ?? []) } } })).map((l) => [l.id, l]));
    const shares = await tx.purchaseRequestItem.findMany({ where: { purchaseOrderItemId: { in: [...lines.keys()] }, request: { status: "FULFILLED" } }, select: { purchaseOrderItemId: true, approved: true } });
    const shared: { ingredientId: string; quantity: number; note: null }[] = [];
    for (const item of items) {
      const line = lines.get(item.purchaseOrderItemId ?? "");
      const arrived = line ? round((Number(line.received) - Number(line.returned)) * Number(line.unitFactor)) : 0;
      const left = shareLeft(arrived, shares.filter((s) => s.purchaseOrderItemId === item.purchaseOrderItemId).map((s) => Number(s.approved)));
      const quantity = Math.min(left, Number(item.approved));
      // No more goods follow once the buyer has closed the order.
      if (quantity < Number(item.approved) && purchase?.status !== "CLOSED") throw new ConflictError(`${item.name}: ${formatQuantity(left, item.unit)} of this order can be handed on, and ${formatQuantity(Number(item.approved), item.unit)} are needed. Receive the goods first, or close the order in Inventory to hand on what arrived.`);
      if (quantity < Number(item.approved)) await tx.purchaseRequestItem.update({ where: { id: item.id }, data: { approved: quantity } });
      if (quantity > 0) shared.push({ ingredientId: line!.ingredientId, quantity, note: null });
    }
    if (!shared.length) throw new ConflictError("Nothing of this order is left to hand on.");
    const transfer = row.buyerId === row.restaurantId ? null : await requestTransfer(actor, {
      fromId: row.buyerId!, toId: row.restaurantId, reason: `Purchase request ${row.number}`, notes: null, neededBy: row.neededBy, items: shared,
    }, tx);
    await tx.purchaseRequest.update({ where: { id: row.id }, data: { status: "FULFILLED", transferId: transfer?.id ?? null } });
    await logOrganization(tx, actor, { branchId: row.restaurantId, kind: "PURCHASE", action: `Handed on ${row.number}`, refId: row.id, details: { transfer: transfer?.number ?? null, items: items.map((i) => ({ name: i.name, unit: i.unit, approved: Number(i.approved), handedOn: shared.find((s) => s.ingredientId === lines.get(i.purchaseOrderItemId ?? "")?.ingredientId)?.quantity ?? 0 })) } });
    return transfer;
  }, TX);
}

/** Answers a request from stock that is already in a warehouse or another branch. */
async function supply(actor: OrgActor, input: { id: string; fromId: string }) {
  const from = actor.at(input.fromId, "transfers.request", "transfers.approve");
  return prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const [row] = await lockRequests(tx, actor, [input.id], ["APPROVED"]);
    if (row.restaurantId === from.id) throw new ConflictError("Choose another branch or a warehouse.");
    const items = row.items.filter((i) => Number(i.approved) > 0);
    const there = await shareIngredients(tx, actor.organization.id, row.restaurantId, from.id, items.map((i) => i.ingredientId));
    const transfer = await requestTransfer(actor, { fromId: from.id, toId: row.restaurantId, reason: `Purchase request ${row.number}`, notes: null, neededBy: row.neededBy, items: items.map((i) => ({ ingredientId: there.get(i.ingredientId)!, quantity: Number(i.approved), note: null })) }, tx);
    await tx.purchaseRequest.update({ where: { id: row.id }, data: { status: "FULFILLED", transferId: transfer.id } });
    await logOrganization(tx, actor, { branchId: row.restaurantId, kind: "PURCHASE", action: `Supplied ${row.number} from ${from.name}`, refId: row.id, details: { transfer: transfer.number } });
    return transfer;
  }, TX);
}

/** The order was cancelled at the buyer, so the request can be ordered again. */
async function reopen(actor: OrgActor, input: { id: string }) {
  await prisma.$transaction(async (tx) => {
    const [row] = await lockRequests(tx, actor, [input.id], ["ORDERED"]);
    const purchase = row.purchaseOrderId ? await tx.purchaseOrder.findUnique({ where: { id: row.purchaseOrderId }, select: { status: true } }) : null;
    if (purchase && purchase.status !== "CANCELLED") throw new ConflictError("The order is still running. Cancel it in Inventory first.");
    await tx.purchaseRequestItem.updateMany({ where: { requestId: row.id }, data: { purchaseOrderItemId: null } });
    await tx.purchaseRequest.update({ where: { id: row.id }, data: { status: "APPROVED", purchaseOrderId: null, buyerId: null } });
    await logOrganization(tx, actor, { branchId: row.restaurantId, kind: "PURCHASE", action: `Opened ${row.number} again`, refId: row.id });
  }, TX);
}

const SHARED_FIELDS = ["company", "contactPerson", "phone", "whatsapp", "email", "country", "city", "address", "taxNumber", "bankTitle", "bankAccount", "paymentTermDays", "leadTimeDays"] as const;

/** Makes a supplier known in other branches. Each branch keeps its own balance, because each one pays its own bills. */
async function shareSupplier(actor: OrgActor, input: { supplierId: string; branchIds: string[] }) {
  const source = await prisma.supplier.findFirst({ where: { id: input.supplierId, restaurant: { branch: { organizationId: actor.organization.id } } } });
  if (!source) throw new NotFoundError("Supplier not found.");
  actor.at(source.restaurantId, "purchases.approve");
  const targets = input.branchIds.filter((b) => b !== source.restaurantId).map((b) => actor.at(b, "purchases.approve"));
  return prisma.$transaction(async (tx) => {
    await lockOrganization(tx, actor.organization.id);
    const values = Object.fromEntries(SHARED_FIELDS.map((key) => [key, source[key]])) as Pick<typeof source, (typeof SHARED_FIELDS)[number]>;
    for (const target of targets) {
      const own = await tx.supplier.findFirst({ where: { restaurantId: target.id, name: { equals: source.name, mode: "insensitive" } }, select: { id: true } });
      const targetId = own?.id ?? (await tx.supplier.create({ data: { ...values, name: source.name, restaurantId: target.id }, select: { id: true } })).id;
      await tx.sharedRecord.createMany({ data: [{ organizationId: actor.organization.id, kind: "SUPPLIER", sourceId: source.id, restaurantId: target.id, targetId, published: { name: source.name } }], skipDuplicates: true });
    }
    await logOrganization(tx, actor, { kind: "PURCHASE", action: `Shared the supplier ${source.name}`, refId: source.id, details: { branches: targets.map((t) => t.name) } });
    return { branches: targets.length };
  }, TX);
}

const COST_DAYS = 90;

/** What each branch really paid per unit, from goods that arrived. Large deliveries weigh more than small ones. */
async function costComparison(organizationId: string, ids: string[]) {
  const [rows, lines, links] = await Promise.all([
    prisma.$queryRaw<{ id: string; quantity: number; cost: number; last: Date }[]>`
      SELECT "ingredientId" AS id, SUM(quantity)::float8 AS quantity, SUM(cost)::float8 AS cost, MAX("createdAt") AS last FROM "StockMovement"
      WHERE "restaurantId" = ANY(${ids}::text[]) AND type = 'PURCHASE' AND quantity > 0 AND "createdAt" >= ${new Date(Date.now() - COST_DAYS * 86_400_000)} GROUP BY 1`,
    stockLines(ids), ingredientLinks(organizationId),
  ]);
  const bought = new Map(rows.map((r) => [r.id, r]));
  return groupStock(lines, links).flatMap((group) => {
    const places = group.flatMap((l) => { const b = bought.get(l.id); return b ? [{ branchId: l.branchId, quantity: round(b.quantity), unitCost: b.cost / b.quantity, last: b.last }] : []; });
    if (!places.length) return [];
    const best = Math.min(...places.map((p) => p.unitCost)), { unit, factor } = LARGE[group[0].unit] ?? { unit: group[0].unit, factor: 1 };
    return [{
      id: group[0].id, name: group[0].name, unit, average: roundMoney((places.reduce((s, p) => s + p.unitCost * p.quantity, 0) / places.reduce((s, p) => s + p.quantity, 0)) * factor),
      places: places.map((p) => ({ branchId: p.branchId, last: p.last, quantity: round(p.quantity / factor), price: roundMoney(p.unitCost * factor), extra: roundMoney((p.unitCost - best) * p.quantity) })).sort((a, b) => a.price - b.price),
      extra: roundMoney(places.reduce((s, p) => s + (p.unitCost - best) * p.quantity, 0)),
    }];
  }).sort((a, b) => b.extra - a.extra || a.name.localeCompare(b.name));
}

/** One line per supplier, however many branches buy from it. */
async function supplierComparison(organizationId: string, ids: string[]) {
  const [suppliers, links, figures, deliveries] = await Promise.all([
    prisma.supplier.findMany({ where: { restaurantId: { in: ids } }, select: { id: true, name: true, restaurantId: true, phone: true, isActive: true, openingBalance: true, leadTimeDays: true }, orderBy: { name: "asc" } }),
    prisma.sharedRecord.findMany({ where: { organizationId, kind: "SUPPLIER" }, select: { sourceId: true, targetId: true } }),
    prisma.$queryRaw<{ id: string; bought: number; paid: number; returned: number }[]>`
      SELECT s.id, COALESCE((SELECT SUM(v) FROM (SELECT SUM(i.received * i."unitPrice") * CASE WHEN SUM(i.quantity * i."unitPrice") > 0 THEN (SUM(i.quantity * i."unitPrice") + p.tax + p.transport + p."otherCharges" - p.discount) / SUM(i.quantity * i."unitPrice") ELSE 1 END AS v
          FROM "PurchaseOrder" p JOIN "PurchaseOrderItem" i ON i."purchaseOrderId" = p.id WHERE p."supplierId" = s.id GROUP BY p.id) x), 0)::float8 AS bought,
        COALESCE((SELECT SUM(amount) FROM "SupplierPayment" y WHERE y."supplierId" = s.id AND y.kind = 'PAYMENT'), 0)::float8 AS paid,
        COALESCE((SELECT SUM(amount) FROM "SupplierPayment" y WHERE y."supplierId" = s.id AND y.kind = 'RETURN_CREDIT'), 0)::float8 AS returned
      FROM "Supplier" s WHERE s."restaurantId" = ANY(${ids}::text[])`,
    prisma.$queryRaw<{ id: string; orders: number; days: number; promised: number; late: number; received: number; rejected: number }[]>`
      SELECT p."supplierId" AS id, COUNT(*)::int AS orders, SUM(EXTRACT(EPOCH FROM m.at - p."orderDate") / 86400)::float8 AS days, COUNT(p."expectedAt")::int AS promised,
        COUNT(*) FILTER (WHERE m.at >= p."expectedAt" + interval '1 day')::int AS late, SUM(i.received)::float8 AS received, SUM(i.rejected)::float8 AS rejected
      FROM "PurchaseOrder" p JOIN LATERAL (SELECT MAX("createdAt") AS at FROM "StockMovement" WHERE "purchaseOrderId" = p.id AND type = 'PURCHASE') m ON m.at IS NOT NULL
      JOIN LATERAL (SELECT SUM(received * "unitFactor") AS received, SUM(rejected * "unitFactor") AS rejected FROM "PurchaseOrderItem" WHERE "purchaseOrderId" = p.id) i ON true
      WHERE p."restaurantId" = ANY(${ids}::text[]) GROUP BY 1`,
  ]);
  const root = new Map(links.map((l) => [l.targetId, l.sourceId]));
  return [...Map.groupBy(suppliers, (s) => s.name.trim().toLowerCase()).values()].map((own) => {
    const money = own.map((s) => { const f = figures.find((x) => x.id === s.id); const bought = roundMoney(f?.bought ?? 0); return { id: s.id, branchId: s.restaurantId, bought, paid: roundMoney(f?.paid ?? 0), owed: sumMoney([s.openingBalance, bought, -(f?.paid ?? 0), -(f?.returned ?? 0)]) }; });
    const seen = deliveries.filter((d) => own.some((s) => s.id === d.id));
    const sum = (key: "orders" | "days" | "promised" | "late" | "received" | "rejected") => seen.reduce((s, d) => s + d[key], 0);
    return {
      id: own.find((s) => !root.has(s.id))?.id ?? own[0].id, name: own[0].name, phone: own.find((s) => s.phone)?.phone ?? null, branches: money, bought: sumMoney(money.map((m) => m.bought)), paid: sumMoney(money.map((m) => m.paid)), owed: sumMoney(money.map((m) => m.owed)),
      orders: sum("orders"), deliveryDays: sum("orders") ? round(sum("days") / sum("orders"), 1) : null, onTime: sum("promised") ? round((1 - sum("late") / sum("promised")) * 100, 1) : null, rejected: sum("received") + sum("rejected") > 0 ? round((sum("rejected") / (sum("received") + sum("rejected"))) * 100, 1) : null,
    };
  }).sort((a, b) => b.bought - a.bought || a.name.localeCompare(b.name));
}

async function readPurchases(actor: OrgActor, query: URLSearchParams) {
  const mine = actor.where("purchases.request", "purchases.approve");
  const buyers = actor.where("purchases.approve").filter((b) => isOperating(b.status));
  const pick = query.get("ingredients");
  if (pick) {
    actor.at(pick, "purchases.request");
    return { ingredients: (await stockLines([pick])).map((l) => ({ id: l.id, name: l.name, unit: l.unit, onHand: l.onHand, minimum: l.minimum })) };
  }
  const ids = mine.map((b) => b.id), buying = actor.where("purchases.approve").map((b) => b.id);
  const rows = await prisma.purchaseRequest.findMany({ where: { organizationId: actor.organization.id, restaurantId: { in: ids } }, include: { items: { orderBy: { name: "asc" } } }, orderBy: { createdAt: "desc" }, take: 300 });
  const [orders, transfers, suppliers, costs, options, owed] = await Promise.all([
    prisma.purchaseOrder.findMany({ where: { id: { in: rows.flatMap((r) => r.purchaseOrderId ?? []) } }, select: { id: true, number: true, status: true, restaurantId: true, expectedAt: true, supplier: { select: { name: true } }, items: { select: { id: true, quantity: true, received: true, unit: true, unitFactor: true, ingredient: { select: { name: true, baseUnit: true } } } } } }),
    prisma.stockTransfer.findMany({ where: { id: { in: rows.flatMap((r) => r.transferId ?? []) } }, select: { id: true, number: true, status: true } }),
    buying.length ? supplierComparison(actor.organization.id, buying) : [], buying.length ? costComparison(actor.organization.id, buying) : [],
    prisma.supplier.findMany({ where: { restaurantId: { in: buyers.map((b) => b.id) }, isActive: true }, select: { id: true, name: true, restaurantId: true }, orderBy: { name: "asc" } }), owedToSuppliers(buying),
  ]);
  const nameOf = new Map(actor.branches.map((b) => [b.id, b.name]));
  return {
    branches: mine.filter((b) => isOperating(b.status)).map((b) => ({ id: b.id, name: b.name, kind: b.kind, mayRequest: actor.permissionsAt(b.id).includes("purchases.request") })),
    buyers: buyers.map((b) => ({ id: b.id, name: b.name, kind: b.kind, suppliers: options.filter((s) => s.restaurantId === b.id).map(({ id, name }) => ({ id, name })) })),
    counts: { pending: rows.filter((r) => r.status === "PENDING").length, approved: rows.filter((r) => r.status === "APPROVED").length, ordered: rows.filter((r) => r.status === "ORDERED").length, owed: sumMoney([...owed.values()]) },
    rows: rows.map((r) => {
      const purchase = orders.find((o) => o.id === r.purchaseOrderId), transfer = transfers.find((t) => t.id === r.transferId), rights = actor.permissionsAt(r.restaurantId), may = rights.includes("purchases.approve");
      return {
        id: r.id, number: r.number, status: r.status, branch: nameOf.get(r.restaurantId), branchId: r.restaurantId, neededBy: r.neededBy, note: r.note, requestedBy: r.requestedBy, createdAt: r.createdAt, decidedBy: r.decidedBy, decisionNote: r.decisionNote,
        items: r.items.map((i) => ({ id: i.id, name: i.name, unit: i.unit, quantity: Number(i.quantity), approved: Number(i.approved) })),
        order: purchase ? { number: purchase.number, status: purchase.status, supplier: purchase.supplier.name, buyer: nameOf.get(purchase.restaurantId), expectedAt: purchase.expectedAt } : null, transfer: transfer ?? null,
        steps: [...(r.status === "PENDING" && may ? ["decide"] : []), ...(r.status === "APPROVED" && may ? ["order", "supply"] : []), ...(r.status === "ORDERED" && may ? [purchase?.status === "CANCELLED" || !purchase ? "reopen" : "distribute"] : []), ...(["PENDING", "APPROVED"].includes(r.status) && rights.includes("purchases.request") ? ["cancel"] : [])],
      };
    }),
    /** Which branch gets how much of each combined order. */
    allocations: orders.map((o) => ({ id: o.id, number: o.number, status: o.status, supplier: o.supplier.name, buyer: nameOf.get(o.restaurantId), items: o.items.map((i) => ({ id: i.id, name: i.ingredient.name, unit: i.ingredient.baseUnit, ordered: round(Number(i.quantity) * Number(i.unitFactor)), received: round(Number(i.received) * Number(i.unitFactor)), parts: rows.flatMap((r) => r.items.filter((x) => x.purchaseOrderItemId === i.id).map((x) => ({ request: r.number, branch: nameOf.get(r.restaurantId), quantity: Number(x.approved), handedOn: r.status === "FULFILLED" }))) })) })),
    suppliers: suppliers.map((s) => ({ ...s, branches: s.branches.map((b) => ({ ...b, branch: nameOf.get(b.branchId) })) })),
    costs: costs.map((c) => ({ ...c, places: c.places.map((p) => ({ ...p, branch: nameOf.get(p.branchId) })) })),
    costDays: COST_DAYS,
  };
}

export const purchasesResource = {
  any: ["purchases.request", "purchases.approve"],
  read: readPurchases,
  actions: {
    request: orgAction(["purchases.request"], requestSchema, request),
    decide: orgAction(["purchases.approve"], decideSchema, decide),
    cancel: orgAction(["purchases.request"], z.object({ id }), cancel),
    order: orgAction(["purchases.approve"], orderSchema, order),
    distribute: orgAction(["purchases.approve"], z.object({ id }), distribute),
    supply: orgAction(["purchases.approve"], z.object({ id, fromId: id }), supply),
    reopen: orgAction(["purchases.approve"], z.object({ id }), reopen),
    shareSupplier: orgAction(["purchases.approve"], z.object({ supplierId: id, branchIds: z.array(id).min(1, "Choose at least one branch.").max(200) }), shareSupplier),
  },
} satisfies OrgResource;
