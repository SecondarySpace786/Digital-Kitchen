import "server-only";
import { inBackground } from "@/lib/background";
import { newReceiptNumber } from "@/lib/receipt-number";
import {
  canMoveRequest, kindOfType, REAL_REQUEST, STAGE_OF_STATUS, STAGE_TIME, STATUS_OF_STAGE, type RequestKind, type RequestStage,
} from "@/lib/cx/service-requests";
import { cxReady } from "@/services/cx/ready";
import { syncRecoveryOrder } from "@/services/cx/recovery-order";
import { syncOrderStock } from "@/services/inventory/order-stock.service";
import { refreshAvailability } from "@/services/inventory/availability.service";
import {
  DeliveryStatus,
  OrderStatus,
  PaymentMethod,
  Prisma,
  ServiceRequestStatus,
} from "@prisma/client";
import { placeLabel } from "@/lib/order-place";
import { prisma } from "@/lib/prisma";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { describeOptions } from "@/lib/order-options";
import { canSetOrderStatus } from "@/lib/access";
import { cookStationIds, orderScope, stationItemScope, tableScope } from "@/lib/scope";
import type { TenantSession } from "@/types";
import { assertOrderMove, followOrder } from "@/services/delivery/lifecycle.service";
import { heldOrders } from "@/services/delivery/kitchen-gate";
import { deliveryReady } from "@/services/delivery/ready";
import { deliverySoon } from "@/services/delivery/soon";
import { recordStaffActivitySafe } from "@/lib/activity";
import { PIN_DEV_USER_ID } from "@/lib/auth-mode";
import {
  emailReceiptAfterPayment,
  readReceiptDelivery,
} from "@/services/receipt.service";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
import { releaseTableIfFinished, settleOrder } from "@/services/dining-session.service";
import { balanceDue, canMoveOrder, CLOSED_ORDER_STATUSES } from "@/lib/settlement";
import { sendWhatsAppAlert } from "@/lib/whatsapp";

/**
 * Resolves a valid database user ID for foreign key columns (like approvedById or handledById).
 * Returns null for development/PIN users or nonexistent IDs to prevent FK constraint failures.
 */
async function resolveStaffUserId(
  client: Prisma.TransactionClient | typeof prisma,
  userId: string | undefined | null
): Promise<string | null> {
  if (!userId || userId === PIN_DEV_USER_ID) {
    return null;
  }
  const user = await client.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  return user?.id ?? null;
}

const mergeById = <T extends { id: string; createdAt: Date }>(first: T[], rest: T[]) =>
  [...new Map([...first, ...rest].map((row) => [row.id, row])).values()].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );

export async function listRestaurantOrders(restaurantId: string, viewer?: TenantSession) {
  const stationIds = viewer ? cookStationIds(viewer) : null;
  const itemScope = stationItemScope(stationIds);
  const where = {
    restaurantId,
    ...(viewer ? orderScope(viewer) : {}),
    ...(stationIds ? { items: { some: itemScope } } : {}),
  };
  const query = {
    orderBy: { createdAt: "desc" },
    include: {
      table: { select: { id: true, number: true, name: true, zone: true } },
      delivery: { select: { status: true } },
      items: {
        where: itemScope,
        orderBy: { createdAt: "asc" },
        include: {
          kitchenStation: { select: { id: true, name: true, code: true, color: true } },
        },
      },
      payments: {
        where: { status: "SUCCEEDED" },
        select: { id: true, totalPaid: true, tipAmount: true, method: true },
      },
    },
  } satisfies Prisma.OrderFindManyArgs;

  // Every open order is listed; only finished history is limited.
  const [held, open, recent] = await Promise.all([
    heldOrders(restaurantId),
    prisma.order.findMany({ ...query, where: { ...where, status: { notIn: CLOSED_ORDER_STATUSES } } }),
    prisma.order.findMany({ ...query, where, take: 50 }),
  ]);
  const orders = mergeById(open, recent);

  return orders.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    priority: order.priority,
    guestName: order.guestName,
    guestEmail: order.guestEmail,
    subtotal: Number(order.subtotal),
    taxAmount: Number(order.taxAmount),
    serviceCharge: Number(order.serviceCharge),
    tipAmount: Number(order.tipAmount),
    totalAmount: Number(order.totalAmount),
    notes: order.notes,
    createdAt: order.createdAt.toISOString(),
    /** Scheduled for later: the kitchen starts it at this time. */
    heldUntil: held.get(order.id) ?? null,
    orderType: order.orderType,
    deliveryStatus: order.delivery?.status ?? null,
    table: order.table,
    items: order.items.map((item) => ({
      id: item.id,
      nameSnapshot: item.nameSnapshot,
      unitPrice: Number(item.unitPrice),
      quantity: item.quantity,
      notes: item.notes,
      options: describeOptions(item.selectedVariant, item.selectedModifiers),
      status: item.status,
      kitchenStation: item.kitchenStation,
    })),
    paidTotal: order.payments.reduce((sum, p) => sum + Number(p.totalPaid), 0),
  }));
}

/** Call it with the order locked, so that no payment can arrive in between. */
async function assertNothingPaid(tx: Prisma.TransactionClient, orderId: string) {
  const paid = await tx.payment.count({ where: { orderId, status: { in: ["SUCCEEDED", "PENDING"] } } });
  if (paid) throw new ConflictError("Refund or reject this order's payments before cancelling it.");
}

export async function updateOrderStatus(
  viewer: TenantSession & { restaurantId: string },
  orderId: string,
  nextStatus: OrderStatus,
  reason?: string,
  /** When it happened, if this is recorded later. */
  at?: Date,
  /** Refuses when the order is not in this status any more. */
  expected?: OrderStatus
) {
  if (!canSetOrderStatus(viewer, nextStatus)) {
    throw new ForbiddenError(`Your role cannot mark orders as ${nextStatus.toLowerCase()}.`);
  }
  const { restaurantId, userId } = viewer;
  const stationIds = cookStationIds(viewer);
  const itemScope = stationItemScope(stationIds);
  const existing = await prisma.order.findFirst({
    where: {
      id: orderId,
      restaurantId,
      ...orderScope(viewer),
      ...(stationIds ? { items: { some: itemScope } } : {}),
    },
  });
  if (!existing) {
    throw new NotFoundError("Order not found.");
  }

  if (expected && existing.status !== expected) throw new ConflictError("Someone else just changed this order. Look at it again before you continue.");

  // Idempotent duplicate check: if already in the target status, return existing order safely
  if (existing.status === nextStatus) {
    // Another station started first: this one still starts its own dishes.
    if (nextStatus === "PREPARING") await prisma.orderItem.updateMany({ where: { orderId, status: "PENDING", ...itemScope }, data: { status: "PREPARING", startedAt: at ?? new Date() } });
    return {
      id: existing.id,
      status: existing.status,
    };
  }

  if (!canMoveOrder(existing.status, nextStatus)) {
    throw new ConflictError(
      `An order that is ${existing.status.toLowerCase().replaceAll("_", " ")} cannot be moved to ${nextStatus.toLowerCase().replaceAll("_", " ")}.`
    );
  }

  const deliveryTables = existing.orderType === "DELIVERY" && (await deliveryReady());
  if (deliveryTables) await assertOrderMove(restaurantId, orderId, nextStatus);

  const now = at ?? new Date();
  const validStaffId = await resolveStaffUserId(prisma, userId);
  const cxTables = await cxReady();

  // A station cook finishing their items leaves the order open for other stations.
  let orderStatus = nextStatus;
  if (stationIds && nextStatus === "READY") {
    const waiting = await prisma.orderItem.count({
      where: {
        orderId,
        status: { in: ["PENDING", "PREPARING"] },
        kitchenStationId: { notIn: stationIds },
        NOT: { kitchenStationId: null },
      },
    });
    if (waiting > 0) orderStatus = "PREPARING";
  }

  const updated = await prisma.$transaction(async (tx) => {
    const [current] = await tx.$queryRaw<{ status: OrderStatus }[]>`SELECT "status" FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
    if (current?.status !== existing.status) {
      throw new ConflictError("Someone else just changed this order. Look at it again before you continue.");
    }
    if (nextStatus === "CANCELLED" && existing.orderType !== "DELIVERY") await assertNothingPaid(tx, orderId);

    const order = await tx.order.update({
      where: { id: orderId },
      data: {
        status: orderStatus,
        ...(nextStatus === "APPROVED"
          ? { approvedById: validStaffId, approvedAt: now }
          : {}),
        ...(orderStatus === "READY" ? { readyAt: now } : {}),
        ...(nextStatus === "SERVED" ? { servedAt: now } : {}),
        ...(nextStatus === "COMPLETED" ? { completedAt: now } : {}),
      },
    });

    if (nextStatus === "PREPARING") {
      await tx.orderItem.updateMany({
        where: { orderId, status: "PENDING", ...itemScope },
        data: { status: "PREPARING", startedAt: now },
      });
    } else if (nextStatus === "READY") {
      await tx.orderItem.updateMany({
        where: { orderId, status: { in: ["PENDING", "PREPARING"] }, ...itemScope },
        data: { status: "READY", readyAt: now },
      });
    } else if (nextStatus === "SERVED") {
      await tx.orderItem.updateMany({
        where: { orderId },
        data: { status: "SERVED" },
      });
    }

    if (nextStatus === "SERVED") {
      // Completes a bill that was paid before the food arrived.
      await settleOrder(tx, orderId);
    } else await syncOrderLoyalty(tx, orderId);
    // Customers are locked before tables everywhere, so orders and payments cannot block each other.
    if (existing.tableId && (nextStatus === "COMPLETED" || nextStatus === "CANCELLED")) {
      await releaseTableIfFinished(tx, existing.tableId);
    }

    if (deliveryTables) await followOrder(tx, restaurantId, orderId, existing.status, { id: validStaffId, name: viewer.name }, reason);
    else if (existing.orderType === "DELIVERY") {
      const deliveryRecord = await tx.delivery.findUnique({
        where: { orderId },
        select: { id: true, status: true, riderId: true },
      });
      if (deliveryRecord) {
        let mappedDeliveryStatus: DeliveryStatus | null = null;
        if (orderStatus === "PREPARING") mappedDeliveryStatus = "PREPARING";
        else if (orderStatus === "READY") mappedDeliveryStatus = "READY_FOR_PICKUP";
        else if (nextStatus === "CANCELLED") mappedDeliveryStatus = "CANCELLED";
        else if (nextStatus === "COMPLETED" && deliveryRecord.status !== "DELIVERED") {
          mappedDeliveryStatus = "DELIVERED";
        }

        if (mappedDeliveryStatus && mappedDeliveryStatus !== deliveryRecord.status) {
          await tx.delivery.update({
            where: { id: deliveryRecord.id },
            data: {
              status: mappedDeliveryStatus,
              ...(mappedDeliveryStatus === "DELIVERED"
                ? { actualDeliveryAt: now }
                : {}),
            },
          });
          await tx.deliveryStatusHistory.create({
            data: {
              deliveryId: deliveryRecord.id,
              status: mappedDeliveryStatus,
              note: `Synced from Order status (${nextStatus})`,
              changedBy: validStaffId,
            },
          });
          if (
            deliveryRecord.riderId &&
            (mappedDeliveryStatus === "DELIVERED" ||
              mappedDeliveryStatus === "CANCELLED")
          ) {
            const otherActiveForRider = await tx.delivery.count({
              where: {
                restaurantId,
                riderId: deliveryRecord.riderId,
                id: { not: deliveryRecord.id },
                status: {
                  in: ["ASSIGNED", "PICKED_UP", "ON_THE_WAY"],
                },
              },
            });
            if (otherActiveForRider === 0) {
              await tx.deliveryRider.update({
                where: { id: deliveryRecord.riderId },
                data: { availability: "AVAILABLE" },
              });
            }
          }
        }
      }
    }

    await syncOrderStock(tx, orderId);
    if (cxTables) await syncRecoveryOrder(tx, orderId, nextStatus);

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Updated order ${existing.orderNumber} to ${nextStatus}`,
      entityType: "Order",
      entityId: orderId,
    });

    return order;
  }, { timeout: 15000, maxWait: 10000 });

  await refreshAvailability(restaurantId);
  if (deliveryTables) deliverySoon(restaurantId);

  if (nextStatus === "CANCELLED") {
    const rest = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { name: true, currency: true, whatsappAlertPhone: true },
    });
    if (rest) {
      inBackground("ORDER_CANCELLED_ALERT", () => sendWhatsAppAlert(
        viewer.restaurantId,
        `❌ Order Cancelled at ${rest.name}\nOrder: ${updated.orderNumber}\nTotal: ${rest.currency} ${Number(updated.totalAmount).toFixed(2)}`,
        rest.whatsappAlertPhone || undefined
      ));
    }
  }

  return {
    id: updated.id,
    status: updated.status,
  };
}

export async function getFloorMapData(restaurantId: string, viewer?: TenantSession) {
  const cxTables = await cxReady();
  const visibleTables = viewer ? tableScope(viewer) : {};
  const [restaurantMeta, tables, serviceRequests] = await Promise.all([
    prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { floorZonesLayout: true },
    }),
    prisma.table.findMany({
      where: { restaurantId, isActive: true, ...visibleTables },
      orderBy: [{ zone: "asc" }, { number: "asc" }],
      include: {
        assignedWaiter: { select: { id: true, name: true } },
        orders: {
          where: {
            status: { notIn: ["COMPLETED", "CANCELLED"] },
            // A closed visit's unpaid bill belongs on Payments, not on the next guests' table.
            OR: [{ diningSessionId: null }, { diningSession: { status: "OPEN" } }],
          },
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalAmount: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
        },
        serviceRequests: {
          where: { status: { in: ["OPEN", "ACKNOWLEDGED"] }, ...REAL_REQUEST },
          orderBy: { createdAt: "desc" },
        },
      },
    }),
    prisma.serviceRequest.findMany({
      where: {
        restaurantId,
        status: { in: ["OPEN", "ACKNOWLEDGED"] },
        table: visibleTables,
        ...REAL_REQUEST,
      },
      orderBy: { createdAt: "desc" },
      include: {
        ...(cxTables ? { detail: { select: { kind: true, stage: true } } } : {}),
        table: { select: { id: true, number: true, name: true, zone: true } },
      },
    }),
  ]);

  return {
    zonesLayout: Array.isArray(restaurantMeta?.floorZonesLayout)
      ? restaurantMeta.floorZonesLayout
      : null,
    tables: tables.map((t) => ({
      id: t.id,
      number: t.number,
      name: t.name,
      capacity: t.capacity,
      zone: t.zone,
      posX: t.posX,
      posY: t.posY,
      rotation: t.rotation,
      shape: t.shape,
      isPlaced: t.isPlaced,
      status:
        t.orders.length > 0 && t.status === "AVAILABLE"
          ? "OCCUPIED"
          : t.status,
      assignedWaiter: t.assignedWaiter,
      activeOrders: t.orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        totalAmount: Number(o.totalAmount),
        createdAt: o.createdAt.toISOString(),
      })),
      openRequestsCount: t.serviceRequests.length,
    })),
    serviceRequests: serviceRequests.map((r) => ({
      id: r.id,
      kind: (r.detail?.kind as RequestKind | undefined) ?? kindOfType(r.type),
      stage: (r.detail?.stage as RequestStage | undefined) ?? STAGE_OF_STATUS[r.status],
      type: r.type,
      message: r.message,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      table: r.table,
    })),
  };
}

/** Moves a guest's request forward. Older screens send a status, newer ones the exact stage. */
export async function updateServiceRequestStatus(
  viewer: TenantSession & { restaurantId: string },
  requestId: string,
  change: { status: ServiceRequestStatus } | { stage: RequestStage },
  /** When it happened, if this is recorded later. */
  at?: Date
) {
  const { restaurantId, userId } = viewer;
  const cxTables = await cxReady();
  const existing = await prisma.serviceRequest.findFirst({
    where: { id: requestId, restaurantId, table: tableScope(viewer), ...REAL_REQUEST },
  });
  if (!existing) throw new NotFoundError("Service request not found.");
  const detail = cxTables ? await prisma.serviceRequestDetail.findUnique({ where: { serviceRequestId: requestId } }) : null;
  const from = (detail?.stage as RequestStage | undefined) ?? STAGE_OF_STATUS[existing.status];
  const stage = "stage" in change ? change.stage : STAGE_OF_STATUS[change.status];
  const done = { id: existing.id, status: STATUS_OF_STAGE[stage], stage };
  if (from === stage) return done;
  if (!canMoveRequest(from, stage)) throw new ConflictError("This request has already moved on. Refresh to see it.");

  const now = at ?? new Date();
  const staffId = await resolveStaffUserId(prisma, userId);
  await prisma.$transaction(async (tx) => {
    const moved = await tx.serviceRequest.updateMany({
      where: { id: requestId, status: existing.status },
      data: { status: done.status, handledById: staffId, ...(done.status === "RESOLVED" ? { resolvedAt: now } : {}) },
    });
    if (!moved.count) throw new ConflictError("This request has already moved on. Refresh to see it.");
    if (!cxTables) return;
    const times = stage === "REQUESTED" ? {} : { [STAGE_TIME[stage]]: now, ...(detail?.acknowledgedAt || stage === "CANCELLED" ? {} : { acknowledgedAt: now }) };
    await tx.serviceRequestDetail.upsert({
      where: { serviceRequestId: requestId },
      create: { serviceRequestId: requestId, restaurantId, tableId: existing.tableId, kind: kindOfType(existing.type), stage, ...times },
      update: { stage, ...times },
    });
  });
  return done;
}

export async function listPaymentsAndBills(restaurantId: string, viewer?: TenantSession) {
  const visibleOrders = viewer ? orderScope(viewer) : {};
  const billInclude = {
    table: { select: { id: true, number: true, name: true } },
    payments: { where: { status: "SUCCEEDED" } },
  } satisfies Prisma.OrderInclude;
  const [recent, open, payments] = await Promise.all([
    prisma.order.findMany({
      where: {
        restaurantId,
        status: { not: "CANCELLED" },
        ...visibleOrders,
      },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: billInclude,
    }),
    // Open bills are never cut off by the history limit.
    prisma.order.findMany({
      where: {
        restaurantId,
        status: { notIn: CLOSED_ORDER_STATUSES },
        ...visibleOrders,
      },
      orderBy: { createdAt: "desc" },
      include: billInclude,
    }),
    prisma.payment.findMany({
      where: { restaurantId, order: visibleOrders },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            orderType: true,
            table: { select: { number: true } },
          },
        },
        receipts: {
          take: 1,
          select: { recipientEmail: true, payload: true, emailedAt: true },
        },
      },
    }),
  ]);

  return {
    bills: mergeById(open, recent).map((o) => {
      const paidAmount = o.payments.reduce((sum, p) => sum + Number(p.amount), 0);
      const totalAmount = Number(o.totalAmount);
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        guestName: o.guestName,
        guestEmail: o.guestEmail,
        orderType: o.orderType,
        place: placeLabel(o.orderType, o.table?.number),
        totalAmount,
        paidAmount,
        remainingAmount: Math.max(0, Number((totalAmount - paidAmount).toFixed(2))),
        createdAt: o.createdAt.toISOString(),
      };
    }),
    payments: payments.map((p) => ({
      id: p.id,
      orderNumber: p.order.orderNumber,
      place: placeLabel(p.order.orderType, p.order.table?.number),
      amount: Number(p.amount),
      tipAmount: Number(p.tipAmount),
      totalPaid: Number(p.totalPaid),
      method: p.method,
      status: p.status,
      awaitingReview: p.status === "PENDING" && p.provider === "GUEST_SELF_PAY",
      splitLabel: p.splitLabel,
      payerEmail: p.payerEmail,
      delivery: p.receipts[0] ? readReceiptDelivery(p.receipts[0]) : null,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export async function recordTablePayment(
  restaurantId: string,
  userId: string,
  input: {
    orderId: string;
    amount: number;
    tipAmount: number;
    method: PaymentMethod;
    splitLabel?: string;
    payerEmail?: string;
  }
) {
  const order = await prisma.order.findFirst({
    where: { id: input.orderId, restaurantId },
    include: {
      payments: { where: { status: "SUCCEEDED" } },
      restaurant: { select: { name: true, currency: true } },
      table: { select: { number: true } },
    },
  });
  if (!order) {
    throw new NotFoundError("Order not found.");
  }

  if (order.status === "CANCELLED") {
    throw new AppError("This order was cancelled.", 400, "ORDER_CANCELLED");
  }

  if (input.amount <= 0) {
    throw new AppError("Payment amount must be greater than zero.", 400, "INVALID_AMOUNT");
  }

  const totalPaid = Number((input.amount + input.tipAmount).toFixed(2));
  const receiptNumber = newReceiptNumber();

  const recipientEmail = (input.payerEmail ?? order.guestEmail) || null;

  const result = await prisma.$transaction(async (tx) => {
    // Read under the lock: a discount or a cancellation may have been saved a moment ago.
    const [now] = await tx.$queryRaw<{ status: OrderStatus; total: number }[]>`
      SELECT "status", "totalAmount"::float8 AS total FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;
    if (now.status === "CANCELLED") throw new AppError("This order was cancelled.", 400, "ORDER_CANCELLED");
    const paid = await tx.payment.aggregate({
      where: { orderId: order.id, status: "SUCCEEDED" },
      _sum: { amount: true },
    });
    const alreadyPaid = Number(paid._sum.amount ?? 0);
    if (alreadyPaid >= now.total - 0.01) {
      throw new AppError("This order has already been fully paid.", 400, "ALREADY_PAID");
    }
    if (input.amount > now.total - alreadyPaid + 0.01) {
      throw new AppError("Amount is more than the balance due.", 400, "INVALID_AMOUNT");
    }

    const payment = await tx.payment.create({
      data: {
        restaurantId,
        orderId: order.id,
        amount: input.amount,
        tipAmount: input.tipAmount,
        totalPaid,
        method: input.method,
        provider: "MANUAL",
        isTestMode: true,
        status: "SUCCEEDED",
        splitLabel: input.splitLabel || null,
        payerEmail: recipientEmail,
      },
    });

    const receipt = await tx.digitalReceipt.create({
      data: {
        restaurantId,
        orderId: order.id,
        paymentId: payment.id,
        receiptNumber,
        recipientEmail,
        payload: {
          orderNumber: order.orderNumber,
          amount: input.amount,
          tipAmount: input.tipAmount,
          totalPaid,
          method: input.method,
          splitLabel: input.splitLabel || null,
        },
      },
    });

    if (input.tipAmount > 0) {
      await tx.order.update({
        where: { id: order.id },
        data: { tipAmount: { increment: input.tipAmount } },
      });
    }
    await settleOrder(tx, order.id);

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Recorded ${input.method} payment for ${order.orderNumber} (${receiptNumber})`,
      entityType: "Payment",
      entityId: payment.id,
    });

    return {
      paymentId: payment.id,
      receiptId: receipt.id,
      receiptNumber,
    };
  }, { timeout: 15_000, maxWait: 10_000 });

  const delivery = await emailReceiptAfterPayment(result.receiptId, recipientEmail);

  const paymentTemplate = process.env.WHATSAPP_TEMPLATE_PAYMENT?.trim();
  inBackground("PAYMENT_ALERT", () => sendWhatsAppAlert(
    restaurantId,
    `💳 Payment Confirmed at ${order.restaurant.name}\nOrder: ${order.orderNumber}\nReceipt: ${result.receiptNumber}\nMethod: ${input.method}\nAmount: ${order.restaurant.currency} ${totalPaid.toFixed(2)}`,
    undefined,
    paymentTemplate
      ? {
          template: {
            name: paymentTemplate,
            bodyParams: [
              order.restaurant.name,
              order.orderNumber,
              `${order.restaurant.currency} ${totalPaid.toFixed(2)}`,
              input.method,
            ],
          },
        }
      : undefined
  ));

  return {
    paymentId: result.paymentId,
    receiptNumber: result.receiptNumber,
    delivery,
  };
}

/** Staff confirming, or rejecting, a payment a guest reported from their phone. */
export async function reviewGuestPayment(
  restaurantId: string,
  userId: string,
  paymentId: string,
  approve: boolean
) {
  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findFirst({
      where: { id: paymentId, restaurantId, provider: "GUEST_SELF_PAY" },
      include: { order: true },
    });
    if (!payment) throw new NotFoundError("Payment not found.");

    const { order } = payment;
    const [now] = await tx.$queryRaw<{ status: OrderStatus; total: number }[]>`
      SELECT "status", "totalAmount"::float8 AS total FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;
    // Conditional update: a double click or a second cashier cannot process it twice.
    const claimed = await tx.payment.updateMany({
      where: { id: paymentId, status: "PENDING" },
      data: { status: approve ? "SUCCEEDED" : "FAILED" },
    });
    if (claimed.count === 0) throw new ConflictError("This payment was already reviewed.");

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `${approve ? "Confirmed" : "Rejected"} guest payment for ${order.orderNumber}`,
      entityType: "Payment",
      entityId: paymentId,
    });
    if (!approve) return { receiptId: null, payerEmail: null };

    const paid = await tx.payment.aggregate({
      where: { orderId: order.id, status: "SUCCEEDED", id: { not: paymentId } },
      _sum: { amount: true },
    });
    const due = balanceDue(now.total, Number(paid._sum.amount ?? 0));
    if (now.status === "CANCELLED" || Number(payment.amount) > due) {
      throw new ConflictError("This bill has changed. Reject this payment and collect the balance.");
    }

    const receipt = await tx.digitalReceipt.create({
      data: {
        restaurantId,
        orderId: order.id,
        paymentId,
        receiptNumber: newReceiptNumber(),
        recipientEmail: payment.payerEmail,
        payload: {
          orderNumber: order.orderNumber,
          amount: Number(payment.amount),
          tipAmount: Number(payment.tipAmount),
          totalPaid: Number(payment.totalPaid),
          method: payment.method,
          splitLabel: payment.splitLabel,
        },
      },
    });
    if (Number(payment.tipAmount) > 0) {
      await tx.order.update({
        where: { id: order.id },
        data: { tipAmount: { increment: payment.tipAmount } },
      });
    }
    await settleOrder(tx, order.id);
    return { receiptId: receipt.id, payerEmail: payment.payerEmail };
  }, { timeout: 15000, maxWait: 10000 });

  const delivery = result.receiptId
    ? await emailReceiptAfterPayment(result.receiptId, result.payerEmail)
    : null;
  return { approved: approve, delivery };
}
