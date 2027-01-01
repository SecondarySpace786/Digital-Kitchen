import "server-only";
import { inBackground } from "@/lib/background";
import type { Prisma } from "@prisma/client";
import { recordStaffActivitySafe } from "@/lib/activity";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { allocateTenders, changeDue, OverpaymentError } from "@/lib/pos/payments";
import { orderIdFor } from "@/lib/order-id";
import { balanceDue } from "@/lib/settlement";
import { sumMoney, toMinor } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { orderScope } from "@/lib/scope";
import type { PosSettingsInput, SubmitInput } from "@/lib/validations/pos";
import { settleOrder } from "@/services/dining-session.service";
import { refreshAvailability } from "@/services/inventory/availability.service";
import { updateOrderStatus } from "@/services/operations.service";
import { recognize } from "@/services/cx/recognition.service";
import { cxReady } from "@/services/cx/ready";
import { deliveryGround } from "@/services/delivery/order.service";
import { emailReceiptAfterPayment } from "@/services/receipt.service";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
import { assertCan, staffId, type PosActor } from "./context";
import { createOrder, reverseLoyalty, type OfflineTerms } from "./order.service";
import { getPosSettings, setupNeeded } from "./settings.service";

type Tx = Prisma.TransactionClient;

const TX = { timeout: 20_000, maxWait: 10_000 };

/** What a sale taken without a connection adds to a normal one. */
export interface OfflineSaleInput {
  terms: OfflineTerms;
  cashier: string;
  /** Runs in the same transaction before anything is saved. */
  check: (tx: Tx) => Promise<void>;
  /** Cash that was already collected, set against what is really owed. */
  settle?: (due: number) => Pick<SubmitInput, "tenders" | "tip">;
  saved: (tx: Tx, sale: { orderIds: string[]; orderNumber: string | null }) => Promise<void>;
}

const reference = (requestId: string) => requestId.replaceAll("-", "").slice(0, 10).toUpperCase();
const saleId = (restaurantId: string, requestId: string) => orderIdFor("pos", restaurantId, requestId);
export const lockSale = (tx: Tx, restaurantId: string, requestId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${paymentKey(restaurantId, requestId)}))`;
const paymentKey = (restaurantId: string, requestId: string) => `pos:${restaurantId}:${requestId}:`;

/** A repeated submit, from a double click or a retry after a lost reply, returns what the first one did. */
export async function findSale(tx: Tx, restaurantId: string, requestId: string) {
  const [order, payments] = await Promise.all([
    tx.order.findFirst({
      // The second part finds sales made before orders had six-digit numbers.
      where: { restaurantId, OR: [{ id: saleId(restaurantId, requestId) }, { orderNumber: `POS-${reference(requestId)}` }] },
      select: { id: true },
    }),
    tx.payment.findMany({
      where: { restaurantId, providerEventId: { startsWith: paymentKey(restaurantId, requestId) } },
      select: { id: true, orderId: true },
    }),
  ]);
  if (!order && !payments.length) return null;
  const orderIds = [...new Set([...payments.map((p) => p.orderId), ...(order ? [order.id] : [])])];
  return { orderIds, receiptIds: [] as string[], email: null as string | null, repeated: true };
}

/** What each bill still owes, with the rows locked so two terminals cannot both collect it. */
async function lockBills(tx: Tx, actor: PosActor, orderIds: string[]) {
  const bills = [];
  // A stable lock order, so two cashiers settling the same table cannot deadlock.
  for (const orderId of [...orderIds].sort()) {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
    const order = await tx.order.findFirst({
      where: { id: orderId, restaurantId: actor.restaurantId, AND: orderScope(actor) },
      include: { payments: { where: { status: { in: ["SUCCEEDED", "PENDING"] } } } },
    });
    if (!order) throw new NotFoundError("Order not found.");
    if (order.status === "CANCELLED") throw new ConflictError(`Order ${order.orderNumber} was cancelled.`);
    // Money for an unapproved order would be stuck if staff then reject it.
    if (order.status === "PENDING_APPROVAL") {
      throw new ConflictError(`Order ${order.orderNumber} must be approved before it can be paid.`);
    }
    if (order.payments.some((p) => p.status === "PENDING")) {
      throw new ConflictError(`A guest payment for ${order.orderNumber} is waiting for review on the Payments page.`);
    }
    const paid = sumMoney(order.payments.map((p) => p.amount));
    bills.push({ orderId, due: balanceDue(Number(order.totalAmount), paid), orderNumber: order.orderNumber, createdAt: order.createdAt });
  }
  return bills.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

export async function assertDrawerOpen(tx: Tx, restaurantId: string, settings: PosSettingsInput) {
  if (!settings.requireDrawer) return;
  if (!(await tx.cashSession.findFirst({ where: { restaurantId, closedAt: null }, select: { id: true } }))) {
    throw new AppError("Open the cash drawer before taking or returning cash.", 409, "DRAWER_CLOSED");
  }
}

async function takePayments(
  tx: Tx,
  actor: PosActor,
  input: SubmitInput,
  orderIds: string[],
  settings: PosSettingsInput,
  offline?: OfflineSaleInput,
) {
  assertCan(actor, "payments.process");
  if (input.tenders.some((t) => t.method === "CASH")) await assertDrawerOpen(tx, actor.restaurantId, settings);

  const bills = await lockBills(tx, actor, orderIds);
  if (bills.every((b) => b.due === 0)) throw new AppError("This bill is already paid.", 409, "ALREADY_PAID");
  if (offline?.settle) input = { ...input, ...offline.settle(sumMoney(bills.map((b) => b.due))) };
  let allocations;
  try {
    allocations = allocateTenders(bills, input.tenders);
  } catch (error) {
    if (error instanceof OverpaymentError) throw new AppError(`The bill changed. ${error.message}`, 409, "BILL_CHANGED", { due: sumMoney(bills.map((b) => b.due)) });
    throw error;
  }

  const cashOwed = sumMoney([
    ...allocations.filter((a) => a.method === "CASH").map((a) => a.amount),
    allocations[0]?.method === "CASH" ? input.tip : 0,
  ]);
  if (input.cashReceived && toMinor(input.cashReceived) < toMinor(cashOwed)) {
    throw new AppError(`Cash received is less than the ${cashOwed} due in cash.`, 400, "INSUFFICIENT_CASH");
  }
  const change = input.cashReceived ? changeDue(input.cashReceived, cashOwed) : 0;

  const receiptIds: string[] = [];
  const email = input.draft?.guestEmail || null;
  for (const [index, share] of allocations.entries()) {
    const tip = index === 0 ? input.tip : 0;
    const payment = await tx.payment.create({
      data: {
        restaurantId: actor.restaurantId,
        orderId: share.orderId,
        method: share.method,
        status: "SUCCEEDED",
        amount: share.amount,
        tipAmount: tip,
        totalPaid: sumMoney([share.amount, tip]),
        splitLabel: share.label,
        payerEmail: email,
        providerEventId: `${paymentKey(actor.restaurantId, input.requestId)}${index}`,
      },
    });
    const receipt = await tx.digitalReceipt.create({
      data: {
        restaurantId: actor.restaurantId,
        orderId: share.orderId,
        paymentId: payment.id,
        receiptNumber: `RCP-${reference(input.requestId)}-${index + 1}`,
        recipientEmail: email,
        payload: {
          method: share.method,
          amount: share.amount,
          tipAmount: tip,
          cashier: offline?.cashier ?? actor.name,
          ...(offline ? { takenOfflineAt: offline.terms.takenAt.toISOString() } : {}),
          cashReceived: input.cashReceived,
          change,
        },
      },
    });
    receiptIds.push(receipt.id);
    if (tip) await tx.order.update({ where: { id: share.orderId }, data: { tipAmount: { increment: tip } } });
  }

  for (const orderId of new Set(allocations.map((a) => a.orderId))) {
    await tx.delivery.updateMany({
      where: { orderId },
      data: {
        paymentMethod: input.tenders[0].method,
        ...(bills.find((b) => b.orderId === orderId)!.due ===
        sumMoney(allocations.filter((a) => a.orderId === orderId).map((a) => a.amount))
          ? { paymentStatus: "SUCCEEDED" as const }
          : {}),
      },
    });
    await settleOrder(tx, orderId);
  }
  return { receiptIds, email };
}

/**
 * The one way the counter sends food to the kitchen and takes money. A new cart,
 * existing unpaid orders, or both, are handled in a single transaction.
 */
async function recognizeSale(restaurantId: string, orderId: string, draft: NonNullable<SubmitInput["draft"]>) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, select: { diningSessionId: true, guestName: true, delivery: { select: { id: true } } } });
  await recognize(
    restaurantId,
    {
      contextType: "ORDER", contextId: orderId, orderId, sessionId: order?.diningSessionId, deliveryId: order?.delivery?.id, label: order?.guestName,
      channel: draft.orderType === "DELIVERY" ? "ONLINE_DELIVERY" : draft.orderType === "TAKEAWAY" ? "TAKEAWAY" : "POS",
    },
    { customerId: draft.customerId, phone: draft.deliveryPhone, email: draft.guestEmail },
  );
}

export async function submitSale(actor: PosActor, input: SubmitInput, offline?: OfflineSaleInput) {
  if (!input.draft && !input.orderIds.length) throw new AppError("Nothing to submit.", 400);
  if (input.tip && !input.tenders.length) throw new AppError("A tip needs a payment.", 400);
  const { settings, ready } = await getPosSettings(actor.restaurantId);
  if (input.holdId && !ready) throw setupNeeded();
  const actorId = await staffId(actor);
  const ground = input.draft?.orderType === "DELIVERY" ? await deliveryGround(actor.restaurantId, input.draft.deliveryPoint ?? null) : null;

  const result = await prisma.$transaction(async (tx) => {
    await lockSale(tx, actor.restaurantId, input.requestId);
    const repeated = await findSale(tx, actor.restaurantId, input.requestId);
    if (repeated) {
      await offline?.saved(tx, { orderIds: repeated.orderIds, orderNumber: null });
      return repeated;
    }
    await offline?.check(tx);

    if (input.holdId) {
      // Claiming the hold first stops two terminals completing the same cart.
      const claimed = await tx.posHeldOrder.deleteMany({ where: { id: input.holdId, restaurantId: actor.restaurantId } });
      if (!claimed.count) throw new ConflictError("This held order was already completed or removed.");
    }

    const orderIds = [...new Set(input.orderIds)];
    let orderNumber: string | null = null;
    if (input.draft) {
      const order = await createOrder(tx, actor, input.draft, {
        id: saleId(actor.restaurantId, input.requestId),
        offline: offline?.terms,
        actorId,
        settings,
        handOver: input.handOver,
        ground,
      });
      orderIds.push(order.id);
      orderNumber = order.orderNumber;
    }

    const paid = input.tenders.length
      ? await takePayments(tx, actor, input, orderIds, settings, offline)
      : { receiptIds: [], email: null };

    await recordStaffActivitySafe(tx, {
      restaurantId: actor.restaurantId,
      userId: actor.userId,
      action: input.tenders.length
        ? `POS took ${sumMoney(input.tenders.map((t) => t.amount))}${offline ? ` (collected by ${offline.cashier} without a connection)` : ""} for ${orderNumber ?? "open orders"}`
        : `POS sent ${orderNumber} to the kitchen`,
      entityType: "Order",
      entityId: orderIds.at(-1),
    });
    await offline?.saved(tx, { orderIds, orderNumber });
    return { orderIds, ...paid, repeated: false };
  }, TX);

  if (!result.repeated) {
    if (result.receiptIds[0]) inBackground("SALE_RECEIPT", () => emailReceiptAfterPayment(result.receiptIds[0], result.email));
    // The sale is saved: trouble in what follows must not look like a failed sale.
    inBackground("SALE_FOLLOW_UP", async () => {
      await refreshAvailability(actor.restaurantId);
      if (input.draft) await recognizeSale(actor.restaurantId, result.orderIds.at(-1)!, input.draft);
    });
  }
  return { orderIds: result.orderIds, repeated: result.repeated };
}

export async function cancelOrder(actor: PosActor, orderId: string) {
  assertCan(actor, "orders.cancel");
  const paid = await prisma.payment.count({
    where: { orderId, restaurantId: actor.restaurantId, status: { in: ["SUCCEEDED", "PENDING"] } },
  });
  if (paid) throw new ConflictError("Refund or reject this order's payments before cancelling it.");
  await updateOrderStatus(actor, orderId, "CANCELLED");
  await prisma.$transaction((tx) => reverseLoyalty(tx, orderId), TX);
}

/** Returns one payment in full. Books, drawer and reports follow from the payment's new status. */
export async function refundPayment(actor: PosActor, paymentId: string, reason: string) {
  assertCan(actor, "payments.refund");
  const { settings } = await getPosSettings(actor.restaurantId);
  const partRefunds = await cxReady();
  await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({ where: { id: paymentId, restaurantId: actor.restaurantId } });
    if (!payment) throw new NotFoundError("Payment not found.");
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${payment.orderId} FOR UPDATE`;
    if (partRefunds && (await tx.paymentRefund.count({ where: { paymentId } }))) {
      throw new ConflictError("Part of this payment was already refunded through a complaint. Refund the rest there.");
    }
    if (payment.method === "CASH") await assertDrawerOpen(tx, actor.restaurantId, settings);

    // Conditional update: the same money cannot be returned twice.
    const claimed = await tx.payment.updateMany({ where: { id: paymentId, status: "SUCCEEDED" }, data: { status: "REFUNDED" } });
    if (!claimed.count) throw new ConflictError("This payment was already refunded.");
    if (Number(payment.tipAmount)) {
      await tx.order.update({ where: { id: payment.orderId }, data: { tipAmount: { decrement: payment.tipAmount } } });
    }
    if (!(await tx.payment.count({ where: { orderId: payment.orderId, status: "SUCCEEDED" } }))) {
      await reverseLoyalty(tx, payment.orderId);
      await tx.delivery.updateMany({ where: { orderId: payment.orderId }, data: { paymentStatus: "REFUNDED" } });
    }
    await syncOrderLoyalty(tx, payment.orderId);
    await recordStaffActivitySafe(tx, {
      restaurantId: actor.restaurantId,
      userId: actor.userId,
      action: `Refunded ${Number(payment.totalPaid)} (${payment.method}): ${reason}`,
      entityType: "Payment",
      entityId: paymentId,
    });
  }, TX);
}
