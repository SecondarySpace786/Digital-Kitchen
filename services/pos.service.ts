import "server-only";
import type { OrderStatus, OrderType, PaymentMethod, Prisma } from "@prisma/client";
import { recordStaffActivitySafe } from "@/lib/activity";
import { AppError, NotFoundError } from "@/lib/errors";
import { calculatePosTotals } from "@/lib/pos-calc";
import { prisma } from "@/lib/prisma";
import { PIN_DEV_USER_ID } from "@/lib/auth-mode";

export const POS_HOLD_PREFIX = "[POS_HOLD]";

async function resolveSafeUserId(
  client: Prisma.TransactionClient | typeof prisma,
  userId?: string | null
): Promise<string | null> {
  if (!userId || userId === PIN_DEV_USER_ID) return null;
  const found = await client.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  return found?.id ?? null;
}

export async function getPosBootstrapData(restaurantId: string) {
  const [restaurant, categories, menuItems, combos, tables, customers, recentOrders] =
    await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: restaurantId },
        select: {
          id: true,
          name: true,
          slug: true,
          address: true,
          phone: true,
          logoUrl: true,
          currency: true,
          taxRate: true,
          taxLabel: true,
          taxRegistrationNumber: true,
          serviceChargeRate: true,
          receiptFooterNote: true,
          acceptedPaymentMethods: true,
          deliverySettings: {
            select: { defaultFee: true, minOrderAmount: true, freeDeliveryThreshold: true },
          },
        },
      }),
      prisma.menuCategory.findMany({
        where: { restaurantId, isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true },
      }),
      prisma.menuItem.findMany({
        where: { restaurantId },
        orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
        include: {
          category: { select: { id: true, name: true } },
          kitchenStation: { select: { id: true, name: true, code: true, color: true } },
          variants: { orderBy: { priceDelta: "asc" } },
          modifiers: { orderBy: [{ groupName: "asc" }, { name: "asc" }] },
        },
      }),
      prisma.comboDeal.findMany({
        where: { restaurantId, isActive: true },
        orderBy: { name: "asc" },
        include: {
          items: {
            include: { menuItem: { select: { id: true, name: true, kitchenStationId: true } } },
          },
        },
      }),
      prisma.table.findMany({
        where: { restaurantId, isActive: true },
        orderBy: [{ zone: "asc" }, { number: "asc" }],
        include: {
          assignedWaiter: { select: { id: true, name: true } },
          orders: {
            where: {
              status: { in: ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY", "SERVED"] },
            },
            select: {
              id: true,
              orderNumber: true,
              status: true,
              totalAmount: true,
              notes: true,
              payments: {
                where: { status: "SUCCEEDED" },
                select: { totalPaid: true },
              },
            },
          },
        },
      }),
      prisma.customer.findMany({
        where: { restaurantId },
        orderBy: { totalVisits: "desc" },
        take: 100,
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
          loyaltyPoints: true,
          totalVisits: true,
        },
      }),
      prisma.order.findMany({
        where: { restaurantId },
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          table: { select: { id: true, number: true, zone: true } },
          items: {
            select: {
              id: true,
              menuItemId: true,
              comboDealId: true,
              nameSnapshot: true,
              unitPrice: true,
              quantity: true,
              status: true,
              notes: true,
              selectedVariant: true,
              selectedModifiers: true,
            },
          },
          payments: {
            select: {
              id: true,
              method: true,
              status: true,
              amount: true,
              tipAmount: true,
              totalPaid: true,
              splitLabel: true,
              createdAt: true,
            },
          },
          receipts: {
            select: { id: true, receiptNumber: true, createdAt: true },
            take: 1,
            orderBy: { createdAt: "desc" },
          },
        },
      }),
    ]);

  if (!restaurant) {
    throw new NotFoundError("Restaurant not found.");
  }

  const heldOrders = recentOrders.filter(
    (o) => o.status === "PENDING_APPROVAL" && o.notes?.startsWith(POS_HOLD_PREFIX)
  );

  return {
    restaurant: {
      ...restaurant,
      taxRate: Number(restaurant.taxRate),
      serviceChargeRate: Number(restaurant.serviceChargeRate),
      defaultDeliveryFee: Number(restaurant.deliverySettings?.defaultFee ?? 0),
    },
    categories,
    menuItems: menuItems.map((m) => ({
      id: m.id,
      name: m.name,
      description: m.description,
      imageUrl: m.imageUrl,
      basePrice: Number(m.basePrice),
      spiceLevel: m.spiceLevel,
      prepTimeMinutes: m.prepTimeMinutes,
      isAvailable: m.isAvailable,
      isFeatured: m.isFeatured,
      allergens: m.allergens,
      categoryId: m.categoryId,
      categoryName: m.category.name,
      kitchenStation: m.kitchenStation,
      variants: m.variants.map((v) => ({
        id: v.id,
        name: v.name,
        priceDelta: Number(v.priceDelta),
      })),
      modifiers: m.modifiers.map((mod) => ({
        id: mod.id,
        groupName: mod.groupName,
        name: mod.name,
        priceDelta: Number(mod.priceDelta),
        isRequired: mod.isRequired,
        maxSelect: mod.maxSelect,
      })),
    })),
    combos: combos.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      imageUrl: c.imageUrl,
      originalPrice: Number(c.originalPrice),
      comboPrice: Number(c.comboPrice),
      items: c.items.map((it) => ({
        menuItemId: it.menuItemId,
        name: it.menuItem.name,
        quantity: it.quantity,
      })),
    })),
    tables: tables.map((t) => ({
      id: t.id,
      number: t.number,
      zone: t.zone,
      capacity: t.capacity,
      status: t.status,
      waiterName: t.assignedWaiter?.name ?? null,
      activeOrders: t.orders.map((o) => {
        const paid = o.payments.reduce((s, p) => s + Number(p.totalPaid), 0);
        return {
          id: o.id,
          orderNumber: o.orderNumber,
          status: o.status,
          totalAmount: Number(o.totalAmount),
          paid,
          balance: Math.max(0, Number((Number(o.totalAmount) - paid).toFixed(2))),
        };
      }),
    })),
    customers,
    heldOrders: heldOrders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      reference: o.notes?.replace(POS_HOLD_PREFIX, "").trim() || o.orderNumber,
      orderType: o.orderType,
      tableId: o.tableId,
      tableNumber: o.table?.number ?? null,
      guestName: o.guestName,
      totalAmount: Number(o.totalAmount),
      createdAt: o.createdAt.toISOString(),
      items: o.items.map((it) => ({
        id: it.id,
        menuItemId: it.menuItemId,
        comboDealId: it.comboDealId,
        name: it.nameSnapshot,
        unitPrice: Number(it.unitPrice),
        quantity: it.quantity,
        notes: it.notes,
      })),
    })),
    recentOrders: recentOrders.map((o) => {
      const paidTotal = o.payments
        .filter((p) => p.status === "SUCCEEDED")
        .reduce((s, p) => s + Number(p.totalPaid), 0);
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        receiptNumber: o.receipts[0]?.receiptNumber ?? null,
        orderType: o.orderType,
        status: o.status,
        tableNumber: o.table?.number ?? null,
        guestName: o.guestName ?? "Walk-in Guest",
        subtotal: Number(o.subtotal),
        taxAmount: Number(o.taxAmount),
        serviceCharge: Number(o.serviceCharge),
        discountAmount: Number(o.discountAmount),
        tipAmount: Number(o.tipAmount),
        deliveryFee: Number(o.deliveryFee),
        totalAmount: Number(o.totalAmount),
        paidTotal,
        balance: Math.max(0, Number((Number(o.totalAmount) - paidTotal).toFixed(2))),
        notes: o.notes,
        isHeld:
          o.status === "PENDING_APPROVAL" && Boolean(o.notes?.startsWith(POS_HOLD_PREFIX)),
        createdAt: o.createdAt.toISOString(),
        items: o.items.map((it) => ({
          id: it.id,
          name: it.nameSnapshot,
          quantity: it.quantity,
          unitPrice: Number(it.unitPrice),
          status: it.status,
        })),
        payments: o.payments.map((p) => ({
          id: p.id,
          method: p.method,
          status: p.status,
          amount: Number(p.amount),
          tipAmount: Number(p.tipAmount),
          totalPaid: Number(p.totalPaid),
          splitLabel: p.splitLabel,
          createdAt: p.createdAt.toISOString(),
        })),
      };
    }),
  };
}

export interface PosOrderItemInput {
  menuItemId?: string | null;
  comboDealId?: string | null;
  name: string;
  unitPrice: number;
  quantity: number;
  variantName?: string | null;
  variantDelta?: number;
  modifiers?: Array<{ name: string; priceDelta: number }>;
  notes?: string | null;
}

export interface PosCreateOrderInput {
  orderType: OrderType;
  mode: "HOLD" | "SEND_TO_KITCHEN" | "CHECKOUT";
  tableId?: string | null;
  customerId?: string | null;
  guestName?: string | null;
  guestEmail?: string | null;
  deliveryAddress?: string | null;
  deliveryPhone?: string | null;
  deliveryFee?: number;
  discountType?: "NONE" | "FIXED" | "PERCENT";
  discountValue?: number;
  discountReason?: string | null;
  loyaltyDiscount?: number;
  tipAmount?: number;
  notes?: string | null;
  holdReference?: string | null;
  existingOrderId?: string | null;
  items: PosOrderItemInput[];
  payments?: Array<{
    method: PaymentMethod;
    amount: number;
    tipAmount?: number;
    splitLabel?: string;
  }>;
}

export async function createPosOrder(
  restaurantId: string,
  userId: string,
  input: PosCreateOrderInput
) {
  if (input.items.length === 0) {
    throw new AppError("Cart is empty. Add at least one item.", 400);
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { taxRate: true, serviceChargeRate: true, currency: true, name: true },
  });
  if (!restaurant) throw new NotFoundError("Restaurant not found.");

  // Authoritative server-side totals calculation
  const totals = calculatePosTotals({
    lines: input.items.map((it) => ({
      unitPrice: it.unitPrice,
      quantity: it.quantity,
      variantDelta: it.variantDelta ?? 0,
      modifiersTotal: (it.modifiers ?? []).reduce((s, m) => s + Number(m.priceDelta || 0), 0),
    })),
    discountType: input.discountType ?? "NONE",
    discountValue: input.discountValue ?? 0,
    loyaltyDiscount: input.loyaltyDiscount ?? 0,
    taxRatePercent: Number(restaurant.taxRate),
    serviceChargePercent:
      input.orderType === "DINE_IN" ? Number(restaurant.serviceChargeRate) : 0,
    deliveryFee: input.orderType === "DELIVERY" ? (input.deliveryFee ?? 0) : 0,
    tipAmount: input.tipAmount ?? 0,
  });

  // Look up kitchen station mappings for real menu items
  const menuIds = input.items.map((i) => i.menuItemId).filter((id): id is string => Boolean(id));
  const menuRows = menuIds.length
    ? await prisma.menuItem.findMany({
        where: { restaurantId, id: { in: menuIds } },
        select: { id: true, kitchenStationId: true, name: true },
      })
    : [];
  const stationByMenu = new Map(menuRows.map((m) => [m.id, m.kitchenStationId]));

  const actorId = await resolveSafeUserId(prisma, userId);

  return prisma.$transaction(async (tx) => {
    const seq = await tx.order.count({ where: { restaurantId } });
    const orderNumber = `POS-${String(seq + 1).padStart(5, "0")}-${Date.now()
      .toString()
      .slice(-3)}`;

    const paidNow = (input.payments ?? []).reduce((s, p) => s + Number(p.amount || 0), 0);
    const isFullyPaid =
      input.mode === "CHECKOUT" && paidNow >= Math.max(0, totals.grandTotal - 0.01);

    const status: OrderStatus =
      input.mode === "HOLD"
        ? "PENDING_APPROVAL"
        : isFullyPaid
          ? "COMPLETED"
          : "APPROVED";

    const noteParts: string[] = [];
    if (input.mode === "HOLD") {
      noteParts.push(
        `${POS_HOLD_PREFIX} ${input.holdReference?.trim() || input.guestName?.trim() || "Held Order"}`
      );
    }
    if (input.notes?.trim()) noteParts.push(input.notes.trim());
    if (input.discountReason?.trim() && totals.totalDiscount > 0) {
      noteParts.push(`Discount reason: ${input.discountReason.trim()}`);
    }

    // If resuming a held order, remove the old held placeholder before creating updated order
    if (input.existingOrderId) {
      const old = await tx.order.findFirst({
        where: { id: input.existingOrderId, restaurantId, status: "PENDING_APPROVAL" },
        select: { id: true, notes: true },
      });
      if (old && old.notes?.startsWith(POS_HOLD_PREFIX)) {
        await tx.order.delete({ where: { id: old.id } });
      }
    }

    const order = await tx.order.create({
      data: {
        restaurantId,
        tableId: input.orderType === "DINE_IN" ? input.tableId || null : null,
        customerId: input.customerId || null,
        orderNumber,
        orderType: input.orderType,
        deliveryAddress: input.deliveryAddress || null,
        deliveryPhone: input.deliveryPhone || null,
        deliveryFee: totals.deliveryFee,
        guestName: input.guestName?.trim() || "Walk-in Guest",
        guestEmail: input.guestEmail?.trim() || null,
        status,
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        serviceCharge: totals.serviceCharge,
        discountAmount: totals.totalDiscount,
        tipAmount: totals.tipAmount,
        totalAmount: totals.grandTotal,
        notes: noteParts.join(" | ") || null,
        approvedById: input.mode !== "HOLD" ? actorId : null,
        approvedAt: input.mode !== "HOLD" ? new Date() : null,
        completedAt: isFullyPaid ? new Date() : null,
        items: {
          create: input.items.map((it) => {
            const modsSum = (it.modifiers ?? []).reduce(
              (s, m) => s + Number(m.priceDelta || 0),
              0
            );
            const effectiveUnit =
              Number(it.unitPrice) + Number(it.variantDelta ?? 0) + modsSum;
            return {
              menuItemId: it.menuItemId || null,
              comboDealId: it.comboDealId || null,
              kitchenStationId: it.menuItemId
                ? (stationByMenu.get(it.menuItemId) ?? null)
                : null,
              nameSnapshot: it.variantName ? `${it.name} (${it.variantName})` : it.name,
              unitPrice: effectiveUnit,
              quantity: it.quantity,
              selectedVariant: it.variantName
                ? { name: it.variantName, priceDelta: it.variantDelta ?? 0 }
                : undefined,
              selectedModifiers: it.modifiers?.length ? it.modifiers : undefined,
              notes: it.notes || null,
              status: isFullyPaid ? "SERVED" : "PENDING",
            };
          }),
        },
      },
      include: { items: true },
    });

    if (input.orderType === "DINE_IN" && input.tableId && input.mode !== "HOLD") {
      await tx.table.update({
        where: { id: input.tableId },
        data: { status: isFullyPaid ? "NEEDS_CLEANING" : "OCCUPIED" },
      });
    }

    let receiptNumber: string | null = null;
    if (input.payments && input.payments.length > 0 && input.mode === "CHECKOUT") {
      for (const pay of input.payments) {
        if (pay.amount <= 0) continue;
        const tip = Number(pay.tipAmount ?? 0);
        await tx.payment.create({
          data: {
            restaurantId,
            orderId: order.id,
            method: pay.method,
            status: "SUCCEEDED",
            amount: pay.amount,
            tipAmount: tip,
            totalPaid: pay.amount + tip,
            splitLabel: pay.splitLabel || null,
            payerEmail: input.guestEmail || null,
          },
        });
      }

      receiptNumber = `RCP-${order.orderNumber}`;
      await tx.digitalReceipt.create({
        data: {
          restaurantId,
          orderId: order.id,
          receiptNumber,
          recipientEmail: input.guestEmail || null,
          payload: {
            orderNumber: order.orderNumber,
            orderType: order.orderType,
            guestName: order.guestName,
            currency: restaurant.currency,
            totals,
            items: input.items,
            payments: input.payments,
          } as unknown as Prisma.InputJsonValue,
        },
      });
    }

    if (actorId) {
      await recordStaffActivitySafe(tx, {
        restaurantId,
        userId: actorId,
        action:
          input.mode === "HOLD"
            ? `POS held order ${order.orderNumber}`
            : input.mode === "CHECKOUT"
              ? `POS checked out order ${order.orderNumber} (${restaurant.currency} ${totals.grandTotal})`
              : `POS sent order ${order.orderNumber} to kitchen`,
        entityType: "Order",
        entityId: order.id,
      });
    }

    return {
      order,
      totals,
      receiptNumber,
    };
  });
}

export async function cancelHeldPosOrder(restaurantId: string, orderId: string) {
  const existing = await prisma.order.findFirst({
    where: { id: orderId, restaurantId, status: "PENDING_APPROVAL" },
    select: { id: true, notes: true },
  });
  if (!existing || !existing.notes?.startsWith(POS_HOLD_PREFIX)) {
    throw new NotFoundError("Held POS order not found.");
  }
  await prisma.order.delete({ where: { id: orderId } });
  return { deleted: true, id: orderId };
}
