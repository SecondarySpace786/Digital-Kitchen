import "server-only";
import { randomUUID } from "node:crypto";
import { inBackground } from "@/lib/background";
import { billTotals } from "@/lib/bill-totals";
import { sumMoney } from "@/lib/finance/money";
import { lineTotal } from "@/lib/pos/totals";
import { linkCustomer } from "@/services/cx/customer-link.service";
import { recognize } from "@/services/cx/recognition.service";
import { priceItems } from "@/services/pricing.service";
import { syncOrderStock } from "@/services/inventory/order-stock.service";
import { refreshAvailability } from "@/services/inventory/availability.service";
import { randomBytes } from "node:crypto";
import { canMoveDelivery } from "@/lib/settlement";
import { holdBenefits, priceBenefits } from "@/services/loyalty/checkout.service";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
import { recordBalancePayment } from "@/services/payment-ledger.service";
import {
  DeliveryStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  RiderStatus,
} from "@prisma/client";
import { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { PIN_DEV_USER_ID } from "@/lib/auth-mode";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { issueOrderNumber } from "@/services/orders/order-number.service";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppAlert } from "@/lib/whatsapp";
import { assertPayment, attachPlan, feeChangeInput, placeInput, planDelivery } from "@/services/delivery/order.service";
import { deliveryReady } from "@/services/delivery/ready";
import { deliverySoon } from "@/services/delivery/soon";

const ACTIVE_DELIVERY_STATUSES: DeliveryStatus[] = [
  "PENDING",
  "PREPARING",
  "READY_FOR_PICKUP",
  "ASSIGNED",
  "PICKED_UP",
  "ON_THE_WAY",
];

const RIDER_BUSY_STATUSES: DeliveryStatus[] = [
  "ASSIGNED",
  "PICKED_UP",
  "ON_THE_WAY",
];

async function resolveStaffUserId(
  client: Prisma.TransactionClient | typeof prisma,
  userId?: string | null
): Promise<string | null> {
  if (!userId || userId === PIN_DEV_USER_ID) return null;
  const user = await client.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  return user?.id ?? null;
}

function getRangeStart(range: "daily" | "weekly" | "monthly" | "all"): Date | null {
  if (range === "all") return null;
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (range === "weekly") {
    start.setDate(start.getDate() - 6);
  } else if (range === "monthly") {
    start.setDate(start.getDate() - 29);
  }
  return start;
}

export async function getOrCreateDeliverySettings(restaurantId: string) {
  const existing = await prisma.deliverySettings.findUnique({
    where: { restaurantId },
  });
  if (existing) return existing;

  return prisma.deliverySettings.create({
    data: {
      restaurantId,
      isEnabled: true,
      defaultFee: 0,
      minOrderAmount: 0,
      estimatedMinutes: 35,
      availableHours: "11:00 AM - 11:00 PM",
      paymentOptions: ["CASH", "CARD", "EASYPAISA", "JAZZCASH", "BANK_TRANSFER"],
    },
  });
}

/** Gives delivery orders without a delivery record one. Repeating it adds nothing. */
export async function importDeliveryOrders(restaurantId: string) {
  const unlinkedDeliveryOrders = await prisma.order.findMany({
    where: {
      restaurantId,
      orderType: "DELIVERY",
      delivery: null,
    },
    select: {
      id: true,
      orderNumber: true,
      guestName: true,
      deliveryPhone: true,
      deliveryAddress: true,
      totalAmount: true,
      deliveryFee: true,
      status: true,
      createdAt: true,
    },
  });

  if (!unlinkedDeliveryOrders.length) return;
  const settings = await getOrCreateDeliverySettings(restaurantId);
  for (const ord of unlinkedDeliveryOrders) {
    const code = `DEL-${ord.orderNumber.replace(/^ORD-/i, "")}`;
    const initialStatus: DeliveryStatus =
      ord.status === "PREPARING"
        ? "PREPARING"
        : ord.status === "READY"
        ? "READY_FOR_PICKUP"
        : ord.status === "CANCELLED"
        ? "CANCELLED"
        : ord.status === "COMPLETED"
        ? "DELIVERED"
        : "PENDING";

    await prisma.delivery
      .create({
        data: {
          restaurantId,
          orderId: ord.id,
          deliveryCode: code,
          customerName: ord.guestName ?? "Delivery Customer",
          customerPhone: ord.deliveryPhone ?? "Not provided",
          deliveryAddress: ord.deliveryAddress ?? "Address pending",
          orderAmount: ord.totalAmount,
          deliveryFee: ord.deliveryFee,
          status: initialStatus,
          estimatedMinutes: settings.estimatedMinutes,
          estimatedDeliveryAt: new Date(
            ord.createdAt.getTime() + settings.estimatedMinutes * 60000
          ),
          statusHistory: {
            create: {
              status: initialStatus,
              note: "Auto-imported from Delivery Order",
            },
          },
        },
      })
      .catch(() => {
        // Ignore race condition on unique orderId
      });
  }
}

export async function getDeliveryWorkspaceData(
  restaurantId: string,
  range: "daily" | "weekly" | "monthly" | "all" = "monthly"
) {
  const settings = await getOrCreateDeliverySettings(restaurantId);
  await importDeliveryOrders(restaurantId);

  const [restaurant, deliveries, riders, menuItems] = await Promise.all([
    prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { currency: true, name: true, slug: true },
    }),
    prisma.delivery.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            createdAt: true,
            items: {
              select: {
                id: true,
                nameSnapshot: true,
                quantity: true,
                unitPrice: true,
                notes: true,
              },
            },
          },
        },
        rider: {
          select: {
            id: true,
            riderCode: true,
            name: true,
            phone: true,
            photoUrl: true,
            vehicleType: true,
            vehicleReg: true,
            availability: true,
          },
        },
        statusHistory: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            status: true,
            note: true,
            changedBy: true,
            createdAt: true,
          },
        },
      },
    }),
    prisma.deliveryRider.findMany({
      where: { restaurantId },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      include: {
        deliveries: {
          select: {
            id: true,
            status: true,
            deliveryFee: true,
            createdAt: true,
            actualDeliveryAt: true,
          },
        },
      },
    }),
    prisma.menuItem.findMany({
      where: { restaurantId, isAvailable: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        basePrice: true,
        kitchenStationId: true,
      },
    }),
  ]);

  const rangeStart = getRangeStart(range);
  const rangedDeliveries = rangeStart
    ? deliveries.filter((d) => d.createdAt >= rangeStart)
    : deliveries;

  const completedInRange = rangedDeliveries.filter(
    (d) => d.status === "DELIVERED"
  );
  const deliveryDurations = completedInRange
    .filter((d) => d.actualDeliveryAt)
    .map((d) =>
      Math.max(
        1,
        Math.round(
          (d.actualDeliveryAt!.getTime() - d.createdAt.getTime()) / 60000
        )
      )
    );

  const avgDeliveryMinutes =
    deliveryDurations.length > 0
      ? Math.round(
          deliveryDurations.reduce((a, b) => a + b, 0) /
            deliveryDurations.length
        )
      : 0;

  const overview = {
    totalDeliveries: rangedDeliveries.length,
    activeDeliveries: rangedDeliveries.filter((d) =>
      ACTIVE_DELIVERY_STATUSES.includes(d.status)
    ).length,
    pendingDeliveries: rangedDeliveries.filter((d) => d.status === "PENDING")
      .length,
    completedDeliveries: completedInRange.length,
    cancelledDeliveries: rangedDeliveries.filter(
      (d) => d.status === "CANCELLED"
    ).length,
    failedDeliveries: rangedDeliveries.filter((d) => d.status === "FAILED")
      .length,
    totalRevenue: rangedDeliveries
      .filter((d) => d.status !== "CANCELLED" && d.status !== "FAILED")
      .reduce(
        (sum, d) => sum + Number(d.orderAmount) + Number(d.deliveryFee),
        0
      ),
    totalDeliveryFees: rangedDeliveries
      .filter((d) => d.status !== "CANCELLED")
      .reduce((sum, d) => sum + Number(d.deliveryFee), 0),
    avgDeliveryMinutes,
  };

  const riderPerformance = riders.map((r) => {
    const rDeliveries = rangeStart
      ? r.deliveries.filter((d) => d.createdAt >= rangeStart)
      : r.deliveries;
    const rCompleted = rDeliveries.filter((d) => d.status === "DELIVERED");
    const rDurations = rCompleted
      .filter((d) => d.actualDeliveryAt)
      .map((d) =>
        Math.max(
          1,
          Math.round(
            (d.actualDeliveryAt!.getTime() - d.createdAt.getTime()) / 60000
          )
        )
      );
    return {
      id: r.id,
      riderCode: r.riderCode,
      name: r.name,
      phone: r.phone,
      vehicleType: r.vehicleType,
      availability: r.availability,
      isActive: r.isActive,
      totalDeliveries: rDeliveries.length,
      completedDeliveries: rCompleted.length,
      failedDeliveries: rDeliveries.filter((d) => d.status === "FAILED").length,
      cancelledDeliveries: rDeliveries.filter((d) => d.status === "CANCELLED")
        .length,
      avgDeliveryMinutes:
        rDurations.length > 0
          ? Math.round(rDurations.reduce((a, b) => a + b, 0) / rDurations.length)
          : 0,
      totalDeliveryFees: rCompleted.reduce(
        (sum, d) => sum + Number(d.deliveryFee),
        0
      ),
    };
  });

  const parsedAreaFees = Array.isArray(settings.areaFees)
    ? (settings.areaFees as Array<{ area: string; fee: number }>).filter(
        (x) =>
          x &&
          typeof x.area === "string" &&
          x.area.trim().length > 0 &&
          Number.isFinite(Number(x.fee))
      )
    : [];

  return {
    currency: restaurant?.currency ?? "USD",
    restaurantName: restaurant?.name ?? "TableOS",
    restaurantSlug: restaurant?.slug ?? "workspace",
    overview,
    deliveries: deliveries.map((d) => ({
      id: d.id,
      deliveryCode: d.deliveryCode,
      orderId: d.orderId,
      orderNumber: d.order.orderNumber,
      orderStatus: d.order.status,
      customerName: d.customerName,
      customerPhone: d.customerPhone,
      deliveryAddress: d.deliveryAddress,
      orderAmount: Number(d.orderAmount),
      deliveryFee: Number(d.deliveryFee),
      paymentMethod: d.paymentMethod,
      paymentStatus: d.paymentStatus,
      status: d.status,
      estimatedMinutes: d.estimatedMinutes,
      estimatedDeliveryAt: d.estimatedDeliveryAt
        ? d.estimatedDeliveryAt.toISOString()
        : null,
      actualDeliveryAt: d.actualDeliveryAt
        ? d.actualDeliveryAt.toISOString()
        : null,
      notes: d.notes,
      createdAt: d.createdAt.toISOString(),
      rider: d.rider,
      items: d.order.items.map((item) => ({
        id: item.id,
        nameSnapshot: item.nameSnapshot,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        notes: item.notes,
      })),
      statusHistory: d.statusHistory.map((h) => ({
        id: h.id,
        status: h.status,
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      })),
    })),
    riders: riders.map((r) => ({
      id: r.id,
      riderCode: r.riderCode,
      name: r.name,
      phone: r.phone,
      photoUrl: r.photoUrl,
      vehicleType: r.vehicleType,
      vehicleReg: r.vehicleReg,
      availability: r.availability,
      isActive: r.isActive,
      joinedAt: r.joinedAt.toISOString(),
      totalDeliveries: r.deliveries.length,
      completedDeliveries: r.deliveries.filter((d) => d.status === "DELIVERED")
        .length,
    })),
    riderPerformance,
    settings: {
      isEnabled: settings.isEnabled,
      defaultFee: Number(settings.defaultFee),
      minOrderAmount: Number(settings.minOrderAmount),
      freeDeliveryThreshold: settings.freeDeliveryThreshold
        ? Number(settings.freeDeliveryThreshold)
        : null,
      estimatedMinutes: settings.estimatedMinutes,
      availableHours: settings.availableHours,
      areaFees: parsedAreaFees,
      paymentOptions: settings.paymentOptions,
    },
    menuItems: menuItems.map((m) => ({
      id: m.id,
      name: m.name,
      basePrice: Number(m.basePrice),
    })),
  };
}

export const createDeliveryOrderSchema = placeInput.extend({
  customerName: z.string().trim().min(2, "Customer name is required.").max(80),
  customerPhone: z.string().trim().min(6, "Phone number is required.").max(30),
  customerEmail: z.string().trim().email().optional().or(z.literal("")),
  deliveryAddress: z
    .string()
    .trim()
    .min(5, "Complete delivery address is required.")
    .max(300),
  paymentMethod: z
    .enum([
      "CASH",
      "CARD",
      "BANK_TRANSFER",
      "APPLE_PAY",
      "GOOGLE_PAY",
      "EASYPAISA",
      "JAZZCASH",
    ])
    .default("CASH"),
  paymentStatus: z.enum(["PENDING", "SUCCEEDED"]).default("PENDING"),
  deliveryFee: z.coerce.number().min(0).max(50000).optional(),
  feeChange: feeChangeInput.nullish(),
  notes: z.string().trim().max(300).optional().or(z.literal("")),
  riderId: z.string().trim().optional().or(z.literal("")),
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1),
        quantity: z.coerce.number().int().min(1).max(50),
        variantId: z.string().optional(),
        modifierIds: z.array(z.string()).max(40).optional(),
        notes: z.string().trim().max(300).optional(),
      })
    )
    .min(1, "Select at least one dish for the delivery order."),
});

export async function createDeliveryOrder(
  restaurantId: string,
  userId: string,
  input: z.infer<typeof createDeliveryOrderSchema>,
  staffName = "Staff"
) {
  const settings = await getOrCreateDeliverySettings(restaurantId);
  if (!settings.isEnabled) {
    throw new AppError(
      "Delivery orders are currently disabled in Delivery Settings.",
      400,
      "DELIVERY_DISABLED"
    );
  }

  const orderItemsData = await priceItems(prisma, restaurantId, input.items);
  const subtotal = sumMoney(orderItemsData.map((line) => lineTotal(line.unitPrice, line.quantity)));

  const minOrder = Number(settings.minOrderAmount);
  if (minOrder > subtotal) {
    throw new AppError(
      `Minimum delivery order amount is ${minOrder.toFixed(2)}.`,
      400,
      "MIN_ORDER_NOT_MET"
    );
  }

  const freeThreshold = settings.freeDeliveryThreshold
    ? Number(settings.freeDeliveryThreshold)
    : null;
  const plan = await planDelivery(restaurantId, { place: input, subtotal, payment: input.paymentMethod, staff: { name: staffName, change: input.feeChange } });
  const computedFee = plan ? plan.fee :
    freeThreshold !== null && subtotal >= freeThreshold
      ? 0
      : input.deliveryFee !== undefined
      ? input.deliveryFee
      : Number(settings.defaultFee);

  const { taxRate, timezone } = await prisma.restaurant.findUniqueOrThrow({
    where: { id: restaurantId },
    select: { taxRate: true, timezone: true },
  });
  const validStaffId = await resolveStaffUserId(prisma, userId);
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const customerId = await linkCustomer(tx, restaurantId, { name: input.customerName, phone: input.customerPhone, email: input.customerEmail });
    // Happy hours are for everyone. Personal rewards need a checked customer, which the till asks for.
    const checkout = await priceBenefits(tx, { restaurantId, timezone, channel: "DELIVERY", customerId: null, lines: orderItemsData, deliveryFee: computedFee, choice: {} }, { lock: true });
    const { taxAmount, serviceCharge, totalAmount: billed } = billTotals(subtotal, checkout.discount, Number(taxRate), 0);
    const { deliveryFee } = checkout;
    const totalAmount = sumMoney([billed, deliveryFee]);
    if (plan && input.paymentStatus === "PENDING") assertPayment(plan, input.paymentMethod, subtotal, totalAmount);

    const wantedRiderId = input.riderId?.trim() || null;
    // With dispatch available the rider gets an offer after the order is saved.
    const assignedRiderId = plan ? null : wantedRiderId;
    if (assignedRiderId) {
      const rider = await tx.deliveryRider.findFirst({
        where: { id: assignedRiderId, restaurantId, isActive: true },
        select: { id: true },
      });
      if (!rider) {
        throw new NotFoundError("Selected delivery rider not found or inactive.");
      }
    }

    const initialDeliveryStatus: DeliveryStatus = assignedRiderId
      ? "ASSIGNED"
      : "PENDING";

    const orderId = randomUUID();
    const orderNumber = await issueOrderNumber(tx, restaurantId, orderId);
    const order = await tx.order.create({
      data: {
        id: orderId,
        restaurantId,
        tableId: null,
        customerId,
        orderNumber,
        orderType: "DELIVERY",
        deliveryAddress: input.deliveryAddress,
        deliveryPhone: input.customerPhone,
        deliveryFee,
        guestName: input.customerName,
        guestEmail: input.customerEmail || null,
        status: "APPROVED",
        approvedById: validStaffId,
        approvedAt: now,
        subtotal,
        discountAmount: checkout.discount,
        taxAmount,
        serviceCharge,
        totalAmount,
        notes: input.notes || null,
        items: {
          create: orderItemsData,
        },
      },
    });

    await holdBenefits(tx, order, customerId, checkout);

    if (input.paymentStatus === "SUCCEEDED") {
      await tx.payment.create({
        data: {
          restaurantId,
          orderId: order.id,
          amount: totalAmount,
          totalPaid: totalAmount,
          method: input.paymentMethod as PaymentMethod,
          status: "SUCCEEDED",
        },
      });
    }

    const delivery = await tx.delivery.create({
      data: {
        restaurantId,
        orderId: order.id,
        riderId: assignedRiderId,
        deliveryCode: `DEL-${orderNumber.slice(4)}`,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        deliveryAddress: input.deliveryAddress,
        orderAmount: billed,
        deliveryFee,
        paymentMethod: input.paymentMethod as PaymentMethod,
        paymentStatus: input.paymentStatus as PaymentStatus,
        status: initialDeliveryStatus,
        estimatedMinutes: plan?.minutes ?? settings.estimatedMinutes,
        estimatedDeliveryAt: new Date(
          now.getTime() + settings.estimatedMinutes * 60000
        ),
        notes: input.notes || null,
        statusHistory: {
          create: {
            status: initialDeliveryStatus,
            note: assignedRiderId
              ? "Delivery order created and rider assigned"
              : "Delivery order created",
            changedBy: validStaffId,
          },
        },
      },
    });

    if (assignedRiderId) {
      await tx.deliveryRider.update({
        where: { id: assignedRiderId },
        data: { availability: "BUSY" },
      });
    }

    if (plan) {
      const actor = { id: userId, name: staffName };
      await attachPlan(tx, delivery, plan, { address: { area: input.area, landmark: input.landmark, instructions: input.notes || undefined }, charged: deliveryFee }, actor);
      if (wantedRiderId && !plan.schedule) {
        const [{ assignIn }, { lockDelivery }] = [await import("@/services/delivery/dispatch.service"), await import("@/services/delivery/job.service")];
        await assignIn(tx, await lockDelivery(tx, restaurantId, delivery.id), wantedRiderId, actor, plan.rules);
      }
    }

    await syncOrderStock(tx, order.id);

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Created delivery order ${orderNumber} (${delivery.deliveryCode})`,
      entityType: "Delivery",
      entityId: delivery.id,
    });

    return delivery;
  }, { timeout: 20_000, maxWait: 10_000 });

  await recognize(
    restaurantId,
    { contextType: "ORDER", contextId: result.orderId, orderId: result.orderId, deliveryId: result.id, channel: "ONLINE_DELIVERY", label: input.customerName },
    { phone: input.customerPhone, email: input.customerEmail },
  );
  if (plan) deliverySoon(restaurantId);
  return result;
}

/** The older single-status updates would skip cash, codes and history, so they end once those exist. */
async function assertOldEngine() {
  if (await deliveryReady()) throw new ConflictError("Delivery was updated. Reload this page to continue.");
}

export const updateDeliverySchema = z.object({
  status: z
    .enum([
      "PENDING",
      "PREPARING",
      "READY_FOR_PICKUP",
      "ASSIGNED",
      "PICKED_UP",
      "ON_THE_WAY",
      "DELIVERED",
      "CANCELLED",
      "FAILED",
    ])
    .optional(),
  riderId: z.string().trim().nullable().optional(),
  notes: z.string().trim().max(400).nullable().optional(),
  paymentStatus: z.enum(["PENDING", "SUCCEEDED", "FAILED", "REFUNDED"]).optional(),
});

export async function updateDeliveryRecord(
  restaurantId: string,
  deliveryId: string,
  userId: string,
  input: z.infer<typeof updateDeliverySchema>
) {
  await assertOldEngine();
  const existing = await prisma.delivery.findFirst({
    where: { id: deliveryId, restaurantId },
    include: { order: { select: { id: true, status: true } } },
  });
  if (!existing) {
    throw new NotFoundError("Delivery record not found.");
  }

  const validStaffId = await resolveStaffUserId(prisma, userId);
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const previousRiderId = existing.riderId;
    let nextRiderId =
      input.riderId !== undefined ? input.riderId || null : existing.riderId;

    if (input.riderId) {
      const rider = await tx.deliveryRider.findFirst({
        where: { id: input.riderId, restaurantId, isActive: true },
        select: { id: true, name: true },
      });
      if (!rider) {
        throw new NotFoundError("Selected rider not found or inactive.");
      }
      nextRiderId = rider.id;
    }

    if (input.status && !canMoveDelivery(existing.status, input.status)) {
      throw new AppError("This delivery is already finished.", 409, "DELIVERY_FINISHED");
    }

    let nextStatus = input.status ?? existing.status;
    if (
      !input.status &&
      nextRiderId &&
      nextRiderId !== previousRiderId &&
      ["PENDING", "PREPARING", "READY_FOR_PICKUP"].includes(existing.status)
    ) {
      nextStatus = "ASSIGNED";
    }

    const delivery = await tx.delivery.update({
      where: { id: deliveryId },
      data: {
        status: nextStatus,
        riderId: nextRiderId,
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        ...(input.paymentStatus ? { paymentStatus: input.paymentStatus } : {}),
        ...(nextStatus === "DELIVERED" ? { actualDeliveryAt: now } : {}),
      },
    });

    if (input.paymentStatus === "SUCCEEDED") {
      await recordBalancePayment(tx, {
        orderId: existing.orderId,
        method: existing.paymentMethod,
        provider: "DELIVERY",
      });
    }

    // Log status / rider change in DeliveryStatusHistory
    if (nextStatus !== existing.status || nextRiderId !== previousRiderId) {
      const noteParts: string[] = [];
      if (nextRiderId !== previousRiderId) {
        noteParts.push(
          nextRiderId
            ? previousRiderId
              ? "Rider reassigned"
              : "Rider assigned"
            : "Rider unassigned"
        );
      }
      await tx.deliveryStatusHistory.create({
        data: {
          deliveryId,
          status: nextStatus,
          note: noteParts.join(" · ") || `Status updated to ${nextStatus}`,
          changedBy: validStaffId,
        },
      });
    }

    // Update new rider availability
    if (nextRiderId) {
      if (RIDER_BUSY_STATUSES.includes(nextStatus)) {
        await tx.deliveryRider.update({
          where: { id: nextRiderId },
          data: { availability: "BUSY" },
        });
      } else if (
        nextStatus === "DELIVERED" ||
        nextStatus === "CANCELLED" ||
        nextStatus === "FAILED"
      ) {
        const remaining = await tx.delivery.count({
          where: {
            restaurantId,
            riderId: nextRiderId,
            id: { not: deliveryId },
            status: { in: RIDER_BUSY_STATUSES },
          },
        });
        if (remaining === 0) {
          await tx.deliveryRider.update({
            where: { id: nextRiderId },
            data: { availability: "AVAILABLE" },
          });
        }
      }
    }

    // Free previous rider if reassigned
    if (previousRiderId && previousRiderId !== nextRiderId) {
      const prevRemaining = await tx.delivery.count({
        where: {
          restaurantId,
          riderId: previousRiderId,
          id: { not: deliveryId },
          status: { in: RIDER_BUSY_STATUSES },
        },
      });
      if (prevRemaining === 0) {
        await tx.deliveryRider.update({
          where: { id: previousRiderId },
          data: { availability: "AVAILABLE" },
        });
      }
    }

    // Synchronize Order status where appropriate
    let mappedOrderStatus: OrderStatus | null = null;
    if (nextStatus === "PREPARING") mappedOrderStatus = "PREPARING";
    else if (nextStatus === "READY_FOR_PICKUP") mappedOrderStatus = "READY";
    else if (nextStatus === "DELIVERED") mappedOrderStatus = "COMPLETED";
    else if (nextStatus === "CANCELLED") mappedOrderStatus = "CANCELLED";

    if (mappedOrderStatus && mappedOrderStatus !== existing.order.status) {
      await tx.order.update({
        where: { id: existing.orderId },
        data: {
          status: mappedOrderStatus,
          ...(mappedOrderStatus === "READY" ? { readyAt: now } : {}),
          ...(mappedOrderStatus === "COMPLETED" ? { completedAt: now } : {}),
        },
      });
      await syncOrderStock(tx, existing.orderId);
      await syncOrderLoyalty(tx, existing.orderId);
    }

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Updated delivery ${existing.deliveryCode} (${nextStatus})`,
      entityType: "Delivery",
      entityId: deliveryId,
    });

    return delivery;
  });

  await refreshAvailability(restaurantId);

  if (updated.status === "CANCELLED") {
    const rest = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { name: true, whatsappAlertPhone: true },
    });
    if (rest) {
      inBackground("DELIVERY_ALERT", () => sendWhatsAppAlert(
        restaurantId,
        `❌ Delivery Order Cancelled at ${rest.name}\nDelivery Code: ${updated.deliveryCode}`,
        rest.whatsappAlertPhone || undefined
      ));
    }
  }

  return updated;
}

export const riderSchema = z.object({
  id: z.string().trim().optional(),
  name: z.string().trim().min(2, "Rider name is required.").max(80),
  phone: z.string().trim().min(6, "Phone number is required.").max(30),
  photoUrl: z
    .string()
    .trim()
    .refine(
      (val) => !val || val.startsWith("/") || /^https?:\/\/.+/.test(val),
      "Enter a valid image URL or upload a photo."
    )
    .optional()
    .or(z.literal("")),
  vehicleType: z.string().trim().min(2).max(40).default("Motorcycle"),
  vehicleReg: z.string().trim().max(40).optional().or(z.literal("")),
  availability: z.enum(["AVAILABLE", "BUSY", "OFFLINE"]).default("AVAILABLE"),
  isActive: z.boolean().default(true),
});

export async function upsertDeliveryRider(
  restaurantId: string,
  userId: string,
  input: z.infer<typeof riderSchema>
) {
  await assertOldEngine();
  if (input.id) {
    const existing = await prisma.deliveryRider.findFirst({
      where: { id: input.id, restaurantId },
    });
    if (!existing) {
      throw new NotFoundError("Rider not found.");
    }
    const updated = await prisma.deliveryRider.update({
      where: { id: input.id },
      data: {
        name: input.name,
        phone: input.phone,
        photoUrl: input.photoUrl || null,
        vehicleType: input.vehicleType,
        vehicleReg: input.vehicleReg || null,
        availability: input.availability as RiderStatus,
        isActive: input.isActive,
      },
    });
    return updated;
  }

  const count = await prisma.deliveryRider.count({ where: { restaurantId } });
  // The code is the rider portal's only credential, so it must not be guessable.
  const riderCode = `RDR-${String(count + 1).padStart(3, "0")}-${randomBytes(6).toString("hex").toUpperCase()}`;

  const created = await prisma.deliveryRider.create({
    data: {
      restaurantId,
      riderCode,
      name: input.name,
      phone: input.phone,
      photoUrl: input.photoUrl || null,
      vehicleType: input.vehicleType,
      vehicleReg: input.vehicleReg || null,
      availability: input.availability as RiderStatus,
      isActive: input.isActive,
    },
  });

  await recordStaffActivitySafe(prisma, {
    restaurantId,
    userId,
    action: `Added delivery rider ${created.name} (${created.riderCode})`,
    entityType: "DeliveryRider",
    entityId: created.id,
  });

  return created;
}

export const deliverySettingsSchema = z.object({
  isEnabled: z.boolean(),
  defaultFee: z.coerce.number().min(0).max(50000),
  minOrderAmount: z.coerce.number().min(0).max(500000),
  freeDeliveryThreshold: z.coerce
    .number()
    .min(0)
    .max(500000)
    .nullable()
    .optional(),
  estimatedMinutes: z.coerce.number().int().min(5).max(240),
  availableHours: z.string().trim().min(2).max(80),
  areaFees: z
    .array(
      z.object({
        area: z.string().trim().min(1).max(80),
        fee: z.coerce.number().min(0).max(50000),
      })
    )
    .optional(),
  paymentOptions: z
    .array(
      z.enum([
        "CASH",
        "CARD",
        "BANK_TRANSFER",
        "APPLE_PAY",
        "GOOGLE_PAY",
        "EASYPAISA",
        "JAZZCASH",
      ])
    )
    .min(1, "Select at least one delivery payment option."),
});

export async function updateDeliverySettings(
  restaurantId: string,
  userId: string,
  input: z.infer<typeof deliverySettingsSchema>
) {
  await assertOldEngine();
  const updated = await prisma.deliverySettings.upsert({
    where: { restaurantId },
    create: {
      restaurantId,
      isEnabled: input.isEnabled,
      defaultFee: input.defaultFee,
      minOrderAmount: input.minOrderAmount,
      freeDeliveryThreshold:
        input.freeDeliveryThreshold && input.freeDeliveryThreshold > 0
          ? input.freeDeliveryThreshold
          : null,
      estimatedMinutes: input.estimatedMinutes,
      availableHours: input.availableHours,
      ...(input.areaFees !== undefined ? { areaFees: input.areaFees } : {}),
      paymentOptions: input.paymentOptions,
    },
    update: {
      isEnabled: input.isEnabled,
      defaultFee: input.defaultFee,
      minOrderAmount: input.minOrderAmount,
      freeDeliveryThreshold:
        input.freeDeliveryThreshold && input.freeDeliveryThreshold > 0
          ? input.freeDeliveryThreshold
          : null,
      estimatedMinutes: input.estimatedMinutes,
      availableHours: input.availableHours,
      ...(input.areaFees !== undefined ? { areaFees: input.areaFees } : {}),
      paymentOptions: input.paymentOptions,
    },
  });

  await recordStaffActivitySafe(prisma, {
    restaurantId,
    userId,
    action: "Updated delivery settings",
    entityType: "DeliverySettings",
    entityId: updated.id,
  });

  return {
    isEnabled: updated.isEnabled,
    defaultFee: Number(updated.defaultFee),
    minOrderAmount: Number(updated.minOrderAmount),
    freeDeliveryThreshold: updated.freeDeliveryThreshold
      ? Number(updated.freeDeliveryThreshold)
      : null,
    estimatedMinutes: updated.estimatedMinutes,
    availableHours: updated.availableHours,
    paymentOptions: updated.paymentOptions,
  };
}
