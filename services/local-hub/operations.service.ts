import "server-only";
import { Prisma, type LocalHubOperation } from "@prisma/client";
import { REQUEST_KIND_META, type RequestKind } from "@/lib/cx/service-requests";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { hubOperationSchema, type HubOperation, type OperationReply } from "@/lib/local-hub/cloud-protocol";
import { orderIdFor } from "@/lib/order-id";
import { prisma } from "@/lib/prisma";
import { resolveEffectivePermissions } from "@/lib/rbac";
import { canMoveOrder } from "@/lib/settlement";
import type { OfflineDecision, SyncReply } from "@/lib/validations/offline";
import { listStaffAccess, roleAccess } from "@/lib/viewer";
import { cxReady } from "@/services/cx/ready";
import { discardOfflineSale, syncOfflineSale } from "@/services/offline/offline-sale.service";
import { updateOrderStatus, updateServiceRequestStatus } from "@/services/operations.service";
import { isSupervisor, type PosActor } from "@/services/pos/context";
import { updateTableStatus } from "@/services/table.service";

type Hub = { id: string; restaurantId: string };
type SaleOperation = Extract<HubOperation, { kind: "sale" }>;
type OtherOperation = Exclude<HubOperation, { kind: "sale" }>;
type Settled = { status: "DONE" | "AHEAD" | "REVIEW" | "DISCARDED"; problem?: string; message?: string; requestId?: string };

const key = (hub: Hub, id: string) => ({ restaurantId_id: { restaurantId: hub.restaurantId, id } });
const later = (id: string, code: string, message: string): OperationReply => ({ id, kind: "later", code, message });
const madeBy = (hub: Hub, saleId: string) => orderIdFor("pos", hub.restaurantId, saleId);

/** The people of one restaurant, read once for a whole batch. */
async function actors(hub: Hub) {
  const staff = new Map((await listStaffAccess(hub.restaurantId)).map((p) => [p.id, p]));
  const shell = { email: "", authMode: "traditional" as const, restaurantId: hub.restaurantId, restaurantSlug: null, restaurantName: null };
  return {
    person: (id: string | null): PosActor | null => { const found = id ? staff.get(id) : undefined; return found ? { ...shell, ...found.access, userId: found.id, name: found.name } : null; },
    /** A shared kitchen or dining room screen: the rights of its job, and no person's name on it. */
    screen: (by: HubOperation["by"]): PosActor => {
      const role = by.role === "KITCHEN" || by.role === "CLEANING" ? by.role : "WAITER";
      const permissions = { ...resolveEffectivePermissions(role), "payments.process": false, "orders.create": false, "orders.cancel": false };
      return { ...shell, ...roleAccess(role), permissions, scope: "ENTIRE_RESTAURANT", stationIds: by.stationIds, userId: `device:${by.deviceId}`, name: by.name };
    },
  };
}
type People = Awaited<ReturnType<typeof actors>>;

const details = (operation: HubOperation) => operation as unknown as Prisma.InputJsonValue;

async function note(hub: Hub, operation: HubOperation, settled: Settled) {
  const row = { hubId: hub.id, kind: operation.kind, status: settled.status, deviceId: operation.by.deviceId, userId: operation.by.userId, userName: operation.by.name, happenedAt: new Date(operation.at), details: details(operation), problem: settled.problem ?? null, message: settled.message ?? null };
  await prisma.localHubOperation.upsert({ where: key(hub, operation.id), create: { ...row, id: operation.id, restaurantId: hub.restaurantId }, update: row });
}

async function sale(hub: Hub, people: People, operation: SaleOperation): Promise<OperationReply> {
  const input = { ...operation.operation, sale: { ...operation.operation.sale } };
  if (input.restaurantId !== hub.restaurantId || input.id !== operation.id) return { id: operation.id, kind: "sale", reply: { status: "REVIEW", problem: "OTHER_RESTAURANT", message: "This sale belongs to another restaurant.", facts: null } };
  if (operation.dependsOn) {
    const parent = madeBy(hub, operation.dependsOn);
    const [exists, record] = await Promise.all([prisma.order.count({ where: { id: parent, restaurantId: hub.restaurantId } }), prisma.offlineSale.findUnique({ where: key(hub, operation.dependsOn), select: { status: true } })]);
    if (!exists && record?.status !== "DISCARDED") return later(operation.id, "WAITS_FOR_ORDER", "The order this cash belongs to is not online yet.");
    input.sale.orderIds = [...new Set([...input.sale.orderIds, parent])];
  }
  const person = people.person(operation.by.userId);
  const stored = await prisma.offlineSale.findUnique({ where: key(hub, operation.id) });
  const settled: SyncReply | null = stored?.status === "SYNCED" ? { status: "SYNCED", orderIds: stored.orderIds, orderNumber: stored.orderNumber, syncedAt: (stored.syncedAt ?? stored.updatedAt).toISOString() } : stored?.status === "DISCARDED" ? { status: "DISCARDED", by: stored.decidedByName, reason: stored.message } : null;
  const reply: SyncReply = settled ? settled : person && person.userId === input.takenById
    ? await syncOfflineSale(person, { action: "sync", operation: input })
    : { status: "REVIEW", problem: "PERSON_GONE", message: `${operation.by.name} can no longer sign in. A manager has to accept this sale.`, facts: null };
  const known = await prisma.localHubOperation.findUnique({ where: key(hub, operation.id), select: { status: true } });
  // The whole sale is kept only while somebody has to decide. Afterwards its record is the OfflineSale.
  if (reply.status === "REVIEW") await note(hub, { ...operation, operation: input }, { status: "REVIEW", problem: reply.problem, message: reply.message });
  else if (known) await prisma.localHubOperation.update({ where: key(hub, operation.id), data: { status: reply.status === "SYNCED" ? "DONE" : "DISCARDED", details: {}, problem: null, message: null } });
  return { id: operation.id, kind: "sale", reply };
}

async function orderIdOf(hub: Hub, operation: Extract<OtherOperation, { kind: "order" }>) {
  if ("orderId" in operation.order) return operation.order.orderId;
  const id = madeBy(hub, operation.order.saleId);
  if (await prisma.order.count({ where: { id, restaurantId: hub.restaurantId } })) return id;
  const record = await prisma.offlineSale.findUnique({ where: key(hub, operation.order.saleId), select: { status: true } });
  return record?.status === "DISCARDED" ? "GONE" as const : null;
}

/** Never earlier than it can have been, and never in the future, whatever a clock said. */
const timeOf = (operation: HubOperation, now = new Date()) => new Date(Math.min(now.getTime(), Date.parse(operation.at)));

async function carryOut(hub: Hub, actor: PosActor, operation: OtherOperation): Promise<Settled | "LATER"> {
  const at = timeOf(operation);
  if (operation.kind === "order") {
    const orderId = await orderIdOf(hub, operation);
    if (orderId === null) return "LATER";
    if (orderId === "GONE") return { status: "DISCARDED", message: "The sale was removed." };
    const order = await prisma.order.findFirst({ where: { id: orderId, restaurantId: hub.restaurantId }, select: { status: true, orderNumber: true } });
    if (!order) return { status: "AHEAD", message: "This order is no longer there." };
    if (order.status === "CANCELLED" && operation.status !== "CANCELLED") return { status: "REVIEW", problem: "CANCELLED_ONLINE", message: `${order.orderNumber} was cancelled online, but in the restaurant it was marked ${operation.status.toLowerCase()}.` };
    if (order.status !== operation.status && !canMoveOrder(order.status, operation.status)) {
      return operation.status === "CANCELLED" ? { status: "REVIEW", problem: "ALREADY_FINISHED", message: `${order.orderNumber} was cancelled in the restaurant, but is already finished online.` } : { status: "AHEAD" };
    }
    await updateOrderStatus(actor, orderId, operation.status, operation.reason, at);
    return { status: "DONE" };
  }
  if (operation.kind === "table") {
    await updateTableStatus(actor, operation.tableId, operation.status, at);
    return { status: "DONE" };
  }
  if (operation.kind === "request.move") {
    await updateServiceRequestStatus(actor, operation.requestId, { stage: operation.stage }, at);
    return { status: "DONE" };
  }
  const kind = operation.requestKind as RequestKind;
  const cxTables = await cxReady();
  await prisma.$transaction(async (tx) => {
    if (await tx.serviceRequest.count({ where: { id: operation.id } })) return;
    const table = await tx.table.findFirst({ where: { id: operation.tableId, restaurantId: hub.restaurantId }, select: { activeSessionId: true } });
    if (!table) throw new NotFoundError("Table not found.");
    await tx.serviceRequest.create({
      data: {
        id: operation.id, restaurantId: hub.restaurantId, tableId: operation.tableId, type: REQUEST_KIND_META[kind].type, message: operation.message || null, createdAt: at,
        ...(cxTables ? { detail: { create: { restaurantId: hub.restaurantId, tableId: operation.tableId, sessionId: table.activeSessionId, kind, createdAt: at } } } : {}),
      },
    });
  });
  return { status: "DONE", requestId: operation.id };
}

const settledReply = (row: LocalHubOperation): OperationReply => ({ id: row.id, kind: "other", status: row.status as Settled["status"], problem: row.problem ?? undefined, message: row.message ?? undefined });

async function other(hub: Hub, people: People, operation: OtherOperation): Promise<OperationReply> {
  const actor = people.person(operation.by.userId) ?? (operation.by.userId ? null : people.screen(operation.by));
  let settled: Settled | "LATER";
  try {
    settled = actor ? await carryOut(hub, actor, operation) : { status: "REVIEW", problem: "PERSON_GONE", message: `${operation.by.name} can no longer sign in, so a manager has to confirm this.` };
  } catch (error) {
    if (error instanceof ForbiddenError) settled = { status: "REVIEW", problem: "FORBIDDEN", message: `${operation.by.name}: ${error.message}` };
    // Tables and calls say how things stood at that moment. What the cloud knows by now counts more.
    else if (error instanceof AppError && error.statusCode < 500 && operation.kind !== "order") settled = { status: "AHEAD", message: error.message };
    // Somebody changed the order in the same second: look at it again.
    else if (error instanceof ConflictError && /just changed/.test(error.message)) return later(operation.id, "BUSY", error.message);
    else if (error instanceof AppError && error.statusCode < 500 && error.statusCode !== 429) settled = { status: "REVIEW", problem: error.code, message: error.message };
    else throw error;
  }
  if (settled === "LATER") return later(operation.id, "WAITS_FOR_ORDER", "The order is not online yet.");
  await note(hub, operation, settled);
  return { id: operation.id, kind: "other", ...settled };
}

/** Carries out what happened in the restaurant, in the order it happened. Each entry has its effect once, however often it is sent. */
export async function applyOperations(hub: Hub, entries: unknown[]): Promise<OperationReply[]> {
  if (!entries.length) return [];
  const ids = entries.flatMap((e) => (e && typeof e === "object" && "id" in e ? [String(e.id)] : []));
  const [people, rows] = await Promise.all([actors(hub), prisma.localHubOperation.findMany({ where: { restaurantId: hub.restaurantId, id: { in: ids } } })]);
  const known = new Map(rows.map((r) => [r.id, r]));
  const replies: OperationReply[] = [];
  for (const entry of entries) {
    const parsed = hubOperationSchema.safeParse(entry);
    const id = String((entry as { id?: unknown })?.id ?? "");
    if (!parsed.success) { replies.push(later(id, "UNREADABLE", "The cloud cannot read this entry. Update TableOS or the Hub.")); continue; }
    const operation = parsed.data;
    const before = known.get(operation.id);
    try {
      if (before && operation.kind !== "sale") replies.push(settledReply(before));
      else replies.push(operation.kind === "sale" ? await sale(hub, people, operation) : await other(hub, people, operation));
    } catch (error) {
      console.error("[LOCAL_HUB_OPERATION]", operation.kind, error instanceof Error ? error.message : error);
      replies.push(later(operation.id, "SERVER_BUSY", "The cloud could not take this entry now."));
    }
  }
  return replies;
}

export type HubDecision = { sale: OfflineDecision } | { discard: string } | { accept: true };

/** A supervisor settles what the cloud would not accept by itself. The Hub hears of it at its next contact. */
export async function decideOperation(actor: PosActor, id: string, decision: HubDecision): Promise<Settled | SyncReply> {
  if (!isSupervisor(actor)) throw new ForbiddenError("A manager or the owner must decide this.");
  const row = await prisma.localHubOperation.findUnique({ where: { restaurantId_id: { restaurantId: actor.restaurantId, id } } });
  if (!row) throw new NotFoundError("This entry is no longer there.");
  if (row.status !== "REVIEW") return { status: row.status as Settled["status"] };
  const operation = hubOperationSchema.parse(row.details);
  const finish = (status: Settled["status"], message: string | null) => prisma.localHubOperation.updateMany({ where: { restaurantId: actor.restaurantId, id, status: "REVIEW" }, data: { status, message, problem: null, decidedByName: actor.name, decidedAt: new Date(), ...(row.kind === "sale" ? { details: {} } : {}) } });

  if (operation.kind === "sale") {
    const { operation: input } = operation;
    const cash = [...input.sale.tenders.map((t) => t.amount), input.sale.tip].reduce((a, b) => a + b, 0);
    if ("accept" in decision) throw new AppError("Say how this sale should be recorded.", 400);
    const reply = "discard" in decision
      ? await discardOfflineSale(actor, { action: "discard", reason: decision.discard, operation: { ...input, cash: Math.round(cash * 100) / 100 } })
      : await syncOfflineSale(actor, { action: "sync", operation: input, decision: decision.sale });
    if (reply.status !== "REVIEW") await finish(reply.status === "SYNCED" ? "DONE" : "DISCARDED", "discard" in decision ? decision.discard : null);
    return reply;
  }
  if ("sale" in decision) throw new AppError("This is not a sale.", 400);
  if ("discard" in decision) { await finish("DISCARDED", decision.discard); return { status: "DISCARDED" }; }
  const settled = await carryOut({ id: row.hubId, restaurantId: actor.restaurantId }, actor, operation);
  if (settled === "LATER" || settled.status === "REVIEW") throw new ConflictError(settled === "LATER" ? "The order is not online yet." : settled.message ?? "This still cannot be recorded.");
  await finish(settled.status, settled.message ?? null);
  return settled;
}
