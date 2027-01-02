import "server-only";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
import { syncOrderStock } from "@/services/inventory/order-stock.service";
import { randomInt } from "node:crypto";
import type { Prisma, TableAccessMode } from "@prisma/client";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { cxReadyNow } from "@/services/cx/ready";
import { REAL_REQUEST } from "@/lib/cx/service-requests";
import { staffOf } from "@/services/organization/access.service";
import { syncRecoveryOrder } from "@/services/cx/recovery-order";
import { CLOSED_ORDER_STATUSES, isVisitFinished, statusAfterPayment } from "@/lib/settlement";

type Tx = Prisma.TransactionClient;

const OPEN_ORDERS = { status: { notIn: CLOSED_ORDER_STATUSES } };

export const createJoinCode = () => String(randomInt(0, 10_000)).padStart(4, "0");

/** Serialises concurrent changes to one table. */
export async function lockTable(tx: Tx, tableId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Table" WHERE "id" = ${tableId} FOR UPDATE`;
}

/** Returns the table's open session, starting one when the table has none. */
export async function ensureSession(
  tx: Tx,
  input: { restaurantId: string; tableId: string; mode: TableAccessMode; openedById?: string | null; openedAt?: Date }
) {
  await lockTable(tx, input.tableId);
  const table = await tx.table.findUniqueOrThrow({
    where: { id: input.tableId },
    select: { activeSession: true },
  });
  if (table.activeSession?.status === "OPEN") return table.activeSession;

  const session = await tx.diningSession.create({
    data: {
      restaurantId: input.restaurantId,
      tableId: input.tableId,
      openedById: input.openedById ?? null,
      joinCode: input.mode === "CODE" ? createJoinCode() : null,
      ...(input.openedAt ? { openedAt: input.openedAt } : {}),
    },
  });
  await tx.table.update({
    where: { id: input.tableId },
    data: { activeSessionId: session.id, status: "OCCUPIED" },
  });
  // Orders already open on the table belong to the same visit.
  await tx.order.updateMany({
    where: { tableId: input.tableId, diningSessionId: null, ...OPEN_ORDERS },
    data: { diningSessionId: session.id },
  });
  return session;
}

/** Ends a visit: guests lose access and every joined table goes to cleaning. */
export async function closeSession(tx: Tx, sessionId: string) {
  const tables = await tx.table.findMany({
    where: { activeSessionId: sessionId },
    select: { id: true },
  });
  const tableIds = tables.map((table) => table.id);
  await tx.diningSession.update({
    where: { id: sessionId },
    data: { status: "CLOSED", closedAt: new Date(), joinCode: null },
  });
  const unanswered = { tableId: { in: tableIds }, status: { not: "RESOLVED" }, ...REAL_REQUEST } satisfies Prisma.ServiceRequestWhereInput;
  if (cxReadyNow()) {
    await tx.serviceRequestDetail.updateMany({ where: { request: unanswered }, data: { stage: "CANCELLED", cancelledAt: new Date() } });
  }
  await tx.serviceRequest.updateMany({
    where: unanswered,
    data: { status: "RESOLVED", resolvedAt: new Date() },
  });
  await tx.table.updateMany({
    where: { id: { in: tableIds } },
    data: { activeSessionId: null, status: "NEEDS_CLEANING" },
  });
  if (cxReadyNow()) await tx.sharedCartItem.deleteMany({ where: { sessionId } });
}

/** Closes the visit, or frees a table without one, once its orders are all settled. */
export async function releaseTableIfFinished(tx: Tx, tableId: string) {
  await lockTable(tx, tableId);
  const { activeSessionId } = await tx.table.findUniqueOrThrow({
    where: { id: tableId },
    select: { activeSessionId: true },
  });
  const orders = await tx.order.findMany({
    where: activeSessionId ? { diningSessionId: activeSessionId } : { tableId, ...OPEN_ORDERS },
    select: { status: true },
  });

  if (activeSessionId) {
    if (isVisitFinished(orders.map((order) => order.status))) await closeSession(tx, activeSessionId);
  } else if (orders.length === 0) {
    await tx.table.update({ where: { id: tableId }, data: { status: "NEEDS_CLEANING" } });
  }
}

/** Call after money is received: completes a served order and releases its table. */
export async function settleOrder(tx: Tx, orderId: string) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      status: true,
      totalAmount: true,
      tableId: true,
      payments: { where: { status: "SUCCEEDED" }, select: { amount: true } },
    },
  });
  const paid = order.payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
  const next = statusAfterPayment(order.status, Number(order.totalAmount), paid);
  if (next === order.status) return syncOrderLoyalty(tx, orderId);

  await tx.order.update({ where: { id: orderId }, data: { status: next, completedAt: new Date() } });
  await syncOrderStock(tx, orderId);
  if (cxReadyNow()) await syncRecoveryOrder(tx, orderId, next);
  await syncOrderLoyalty(tx, orderId);
  if (order.tableId) await releaseTableIfFinished(tx, order.tableId);
}

async function findTable(tx: Tx, restaurantId: string, tableId: string) {
  await lockTable(tx, tableId);
  const table = await tx.table.findFirst({
    where: { id: tableId, restaurantId, isActive: true },
    include: { activeSession: true },
  });
  if (!table) throw new NotFoundError("Table not found.");
  return table;
}

async function requireSeatedTable(tx: Tx, restaurantId: string, tableId: string) {
  const table = await findTable(tx, restaurantId, tableId);
  if (!table.activeSession) throw new ConflictError("This table has no active visit.");
  return { ...table, session: table.activeSession };
}

/** Staff closing a visit by hand, for example when guests leave without ordering. */
export async function endVisit(tx: Tx, restaurantId: string, tableId: string) {
  const { session } = await requireSeatedTable(tx, restaurantId, tableId);
  const unsettled = await tx.order.count({ where: { diningSessionId: session.id, ...OPEN_ORDERS } });
  if (unsettled > 0) {
    throw new AppError(
      "Settle or cancel the open orders before closing this visit.",
      409,
      "VISIT_HAS_OPEN_ORDERS"
    );
  }
  await closeSession(tx, session.id);
}

export async function transferVisit(tx: Tx, restaurantId: string, fromId: string, toId: string) {
  const from = await requireSeatedTable(tx, restaurantId, fromId);
  const to = await findTable(tx, restaurantId, toId);
  if (to.activeSession) throw new ConflictError(`Table ${to.number} is already in use. Merge instead.`);
  if (to.status === "NEEDS_CLEANING") throw new ConflictError(`Table ${to.number} still needs cleaning.`);
  if (from.session.guestCount && to.capacity < from.session.guestCount) {
    throw new ConflictError(`Table ${to.number} seats ${to.capacity}, fewer than this party.`);
  }

  await tx.table.update({ where: { id: toId }, data: { activeSessionId: from.session.id, status: "OCCUPIED" } });
  await tx.table.update({ where: { id: fromId }, data: { activeSessionId: null, status: "NEEDS_CLEANING" } });
  await tx.diningSession.update({ where: { id: from.session.id }, data: { tableId: toId } });
  await tx.order.updateMany({
    where: { diningSessionId: from.session.id, tableId: fromId },
    data: { tableId: toId },
  });
  await tx.serviceRequest.updateMany({
    where: { tableId: fromId, status: { not: "RESOLVED" } },
    data: { tableId: toId },
  });
  if (cxReadyNow()) {
    const moved = { where: { sessionId: from.session.id, tableId: fromId }, data: { tableId: toId } };
    await tx.serviceRequestDetail.updateMany(moved);
    await tx.guestParticipant.updateMany(moved);
    await tx.sharedCartItem.updateMany(moved);
  }
}

/** Joins `otherId` to the visit at `tableId`; their bills become one. */
export async function mergeVisit(
  tx: Tx,
  restaurantId: string,
  tableId: string,
  otherId: string,
  mode: TableAccessMode
) {
  if (tableId === otherId) throw new AppError("Choose a different table to merge.", 400, "SAME_TABLE");
  const session = await ensureSession(tx, { restaurantId, tableId, mode });
  const other = await findTable(tx, restaurantId, otherId);
  if (other.activeSession?.id === session.id) return;

  if (other.activeSession) {
    const otherSessionId = other.activeSession.id;
    await tx.order.updateMany({
      where: { diningSessionId: otherSessionId },
      data: { diningSessionId: session.id },
    });
    if (cxReadyNow()) {
      const moved = { where: { sessionId: otherSessionId }, data: { sessionId: session.id } };
      await tx.guestParticipant.updateMany({ ...moved, data: { ...moved.data, isOrganizer: false } });
      await tx.sharedCartItem.updateMany(moved);
      await tx.customerRecognition.updateMany(moved);
    }
    await tx.table.updateMany({
      where: { activeSessionId: otherSessionId },
      data: { activeSessionId: session.id },
    });
    await tx.diningSession.update({
      where: { id: otherSessionId },
      data: { status: "CLOSED", closedAt: new Date(), mergedIntoId: session.id },
    });
  } else {
    await tx.order.updateMany({
      where: { tableId: otherId, ...OPEN_ORDERS },
      data: { diningSessionId: session.id },
    });
    await tx.table.update({ where: { id: otherId }, data: { activeSessionId: session.id, status: "OCCUPIED" } });
  }
}

/** Seats available across every table joined to a visit. */
async function seatsFor(tx: Tx, sessionId: string) {
  const { _sum } = await tx.table.aggregate({ where: { activeSessionId: sessionId }, _sum: { capacity: true } });
  return _sum.capacity ?? 0;
}

export async function setVisitDetails(
  tx: Tx,
  restaurantId: string,
  tableId: string,
  details: { guestCount?: number; notes?: string }
) {
  const { session } = await requireSeatedTable(tx, restaurantId, tableId);
  if (details.guestCount) {
    const seats = await seatsFor(tx, session.id);
    if (details.guestCount > seats) {
      throw new AppError(`These tables seat ${seats}. Merge another table first.`, 409, "OVER_CAPACITY");
    }
  }
  await tx.diningSession.update({
    where: { id: session.id },
    data: { guestCount: details.guestCount, notes: details.notes },
  });
}

/** Ends a visit that still has unpaid orders. They stay on the Payments page to be collected. */
export async function forceEndVisit(tx: Tx, restaurantId: string, tableId: string, reason: string) {
  const { session } = await requireSeatedTable(tx, restaurantId, tableId);
  await tx.diningSession.update({ where: { id: session.id }, data: { closeReason: reason } });
  await closeSession(tx, session.id);
}

/** Separates one merged table, taking the chosen orders and their payments with it. */
export async function splitVisit(
  tx: Tx,
  restaurantId: string,
  tableId: string,
  orderIds: string[],
  mode: TableAccessMode
) {
  const { session } = await requireSeatedTable(tx, restaurantId, tableId);
  const joined = await tx.table.findMany({ where: { activeSessionId: session.id }, select: { id: true } });
  if (joined.length < 2) throw new ConflictError("This table is not merged with another.");

  const staying = joined.find((table) => table.id !== tableId)!;
  if (session.tableId === tableId) {
    await tx.diningSession.update({ where: { id: session.id }, data: { tableId: staying.id } });
  }
  await tx.table.update({ where: { id: tableId }, data: { activeSessionId: null } });
  const next = await ensureSession(tx, { restaurantId, tableId, mode });
  await tx.order.updateMany({
    where: { diningSessionId: session.id, id: { in: orderIds } },
    data: { diningSessionId: next.id, tableId },
  });
  // Orders left behind must not stay attached to the separated table.
  await tx.order.updateMany({
    where: { diningSessionId: session.id, tableId },
    data: { tableId: staying.id },
  });
}

export async function assignVisitWaiter(tx: Tx, restaurantId: string, tableId: string, waiterId: string | null) {
  const { session } = await requireSeatedTable(tx, restaurantId, tableId);
  if (waiterId) {
    const waiter = await tx.user.count({ where: { id: waiterId, isActive: true, ...(await staffOf(restaurantId)) } });
    if (!waiter) throw new NotFoundError("Waiter not found.");
  }
  await tx.table.updateMany({ where: { activeSessionId: session.id }, data: { assignedWaiterId: waiterId } });
}

/** Stops the device that placed an order from ordering again during this visit. */
export async function removeGuest(tx: Tx, restaurantId: string, tableId: string, orderId: string) {
  const { session } = await requireSeatedTable(tx, restaurantId, tableId);
  const order = await tx.order.findFirst({
    where: { id: orderId, diningSessionId: session.id },
    select: { guestKey: true },
  });
  if (!order?.guestKey) throw new NotFoundError("This order was not placed from a guest's phone.");
  if (cxReadyNow()) {
    const removed = await tx.guestParticipant.findFirst({ where: { sessionId: session.id, guestKey: order.guestKey }, select: { id: true } });
    if (removed) {
      await tx.sharedCartItem.deleteMany({ where: { participantId: removed.id } });
      await tx.guestParticipant.update({ where: { id: removed.id }, data: { status: "REMOVED", leftAt: new Date() } });
    }
  }
  await tx.diningSession.update({
    where: { id: session.id },
    data: { revokedGuestKeys: { push: order.guestKey }, joinCode: session.joinCode && createJoinCode() },
  });
}
