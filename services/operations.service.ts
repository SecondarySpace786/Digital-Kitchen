import {
  DeliveryStatus,
  OrderStatus,
  PaymentMethod,
  Prisma,
  ServiceRequestStatus,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { describeOptions } from "@/lib/order-options";
import { canSetOrderStatus } from "@/lib/access";
import { cookStationIds, orderScope, stationItemScope, tableScope } from "@/lib/scope";
import type { TenantSession } from "@/types";
import { recordStaffActivitySafe } from "@/lib/activity";
import { PIN_DEV_USER_ID } from "@/lib/auth-mode";
import {
  emailReceiptAfterPayment,
  readReceiptDelivery,
} from "@/services/receipt.service";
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

export async function listRestaurantOrders(restaurantId: string, viewer?: TenantSession) {
  const stationIds = viewer ? cookStationIds(viewer) : null;
  const itemScope = stationItemScope(stationIds);
  const orders = await prisma.order.findMany({
    where: {
      restaurantId,
      ...(viewer ? orderScope(viewer) : {}),
      ...(stationIds ? { items: { some: itemScope } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      table: { select: { id: true, number: true, name: true, zone: true } },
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
  });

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
    table: order.table ?? {
      id: "delivery",
      number: order.orderType === "TAKEAWAY" ? "TAKEAWAY" : "DELIVERY",
      name: order.orderType === "TAKEAWAY" ? "Takeaway" : "Delivery Order",
      zone: "Delivery",
    },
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

export async function updateOrderStatus(
  viewer: TenantSession & { restaurantId: string },
  orderId: string,
  nextStatus: OrderStatus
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

  // Idempotent duplicate check: if already in the target status, return existing order safely
  if (existing.status === nextStatus) {
    return {
      id: existing.id,
      status: existing.status,
    };
  }

  if (existing.status === "COMPLETED" || existing.status === "CANCELLED") {
    throw new ConflictError("This order is already closed.");
  }

  const now = new Date();
  const validStaffId = await resolveStaffUserId(prisma, userId);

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

    if (
      existing.tableId &&
      (nextStatus === "COMPLETED" || nextStatus === "CANCELLED")
    ) {
      const otherActive = await tx.order.count({
        where: {
          restaurantId,
          tableId: existing.tableId,
          id: { not: orderId },
          status: { notIn: ["COMPLETED", "CANCELLED"] },
        },
      });
      if (otherActive === 0) {
        await tx.table.update({
          where: { id: existing.tableId },
          data: { status: "AVAILABLE" },
        });
      }
    }

    if (existing.orderType === "DELIVERY") {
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

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Updated order ${existing.orderNumber} to ${nextStatus}`,
      entityType: "Order",
      entityId: orderId,
    });

    return order;
  }, { timeout: 15000, maxWait: 10000 });

  if (nextStatus === "CANCELLED") {
    const rest = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { name: true, currency: true, whatsappAlertPhone: true },
    });
    if (rest) {
      void sendWhatsAppAlert(
        `❌ Order Cancelled at ${rest.name}\nOrder: ${updated.orderNumber}\nTotal: ${rest.currency} ${Number(updated.totalAmount).toFixed(2)}`,
        rest.whatsappAlertPhone || undefined
      );
    }
  }

  return {
    id: updated.id,
    status: updated.status,
  };
}

export async function getFloorMapData(restaurantId: string, viewer?: TenantSession) {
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
          where: { status: { notIn: ["COMPLETED", "CANCELLED"] } },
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
          where: { status: { in: ["OPEN", "ACKNOWLEDGED"] } },
          orderBy: { createdAt: "desc" },
        },
      },
    }),
    prisma.serviceRequest.findMany({
      where: {
        restaurantId,
        status: { in: ["OPEN", "ACKNOWLEDGED"] },
        table: visibleTables,
      },
      orderBy: { createdAt: "desc" },
      include: {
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
      type: r.type,
      message: r.message,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      table: r.table,
    })),
  };
}

export async function updateServiceRequestStatus(
  viewer: TenantSession & { restaurantId: string },
  requestId: string,
  status: ServiceRequestStatus
) {
  const { restaurantId, userId } = viewer;
  const existing = await prisma.serviceRequest.findFirst({
    where: { id: requestId, restaurantId, table: tableScope(viewer) },
  });
  if (!existing) {
    throw new NotFoundError("Service request not found.");
  }

  // Idempotent guard: if already at the target status, avoid redundant DB writes
  if (existing.status === status) {
    return {
      id: existing.id,
      status: existing.status,
    };
  }

  const validStaffId = await resolveStaffUserId(prisma, userId);

  const updated = await prisma.serviceRequest.update({
    where: { id: requestId },
    data: {
      status,
      handledById: validStaffId,
      ...(status === "RESOLVED" ? { resolvedAt: new Date() } : {}),
    },
  });

  return {
    id: updated.id,
    status: updated.status,
  };
}

export async function listPaymentsAndBills(restaurantId: string, viewer?: TenantSession) {
  const visibleOrders = viewer ? orderScope(viewer) : {};
  const [orders, payments] = await Promise.all([
    prisma.order.findMany({
      where: {
        restaurantId,
        status: { not: "CANCELLED" },
        ...visibleOrders,
      },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: {
        table: { select: { id: true, number: true, name: true } },
        payments: {
          where: { status: "SUCCEEDED" },
        },
      },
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
    bills: orders.map((o) => {
      const paidAmount = o.payments.reduce((sum, p) => sum + Number(p.amount), 0);
      const totalAmount = Number(o.totalAmount);
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        guestName: o.guestName,
        guestEmail: o.guestEmail,
        tableNumber: o.table?.number ?? "DELIVERY",
        totalAmount,
        paidAmount,
        remainingAmount: Math.max(0, Number((totalAmount - paidAmount).toFixed(2))),
        createdAt: o.createdAt.toISOString(),
      };
    }),
    payments: payments.map((p) => ({
      id: p.id,
      orderNumber: p.order.orderNumber,
      tableNumber: p.order.table?.number ?? "DELIVERY",
      amount: Number(p.amount),
      tipAmount: Number(p.tipAmount),
      totalPaid: Number(p.totalPaid),
      method: p.method,
      status: p.status,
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

  if (input.amount <= 0) {
    throw new AppError("Payment amount must be greater than zero.", 400, "INVALID_AMOUNT");
  }

  const totalPaid = Number((input.amount + input.tipAmount).toFixed(2));
  const receiptNumber = `RCP-${Date.now().toString(36).toUpperCase().slice(-7)}`;

  const recipientEmail = (input.payerEmail ?? order.guestEmail) || null;

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;
    const paid = await tx.payment.aggregate({
      where: { orderId: order.id, status: "SUCCEEDED" },
      _sum: { amount: true },
    });
    const alreadyPaid = Number(paid._sum.amount ?? 0);
    if (alreadyPaid >= Number(order.totalAmount) - 0.01) {
      throw new AppError("This order has already been fully paid.", 400, "ALREADY_PAID");
    }
    // Rejects a repeated submit of a part payment that would overcharge the bill.
    if (input.amount > Number(order.totalAmount) - alreadyPaid + 0.01) {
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

    const newPaidTotal = alreadyPaid + input.amount;
    if (newPaidTotal >= Number(order.totalAmount) - 0.01) {
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: "COMPLETED",
          tipAmount: { increment: input.tipAmount },
          completedAt: new Date(),
        },
      });
      if (order.tableId) {
        await tx.table.update({
          where: { id: order.tableId },
          data: { status: "AVAILABLE" },
        });
      }
    } else if (input.tipAmount > 0) {
      await tx.order.update({
        where: { id: order.id },
        data: { tipAmount: { increment: input.tipAmount } },
      });
    }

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
  });

  const delivery = await emailReceiptAfterPayment(result.receiptId, recipientEmail);

  const paymentTemplate = process.env.WHATSAPP_TEMPLATE_PAYMENT?.trim();
  void sendWhatsAppAlert(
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
  );

  return {
    paymentId: result.paymentId,
    receiptNumber: result.receiptNumber,
    delivery,
  };
}
