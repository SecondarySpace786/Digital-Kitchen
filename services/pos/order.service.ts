import "server-only";
import type { Prisma } from "@prisma/client";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { OptionError, priceDish } from "@/lib/pos/pricing";
import { posTotals } from "@/lib/pos/totals";
import { tableScope } from "@/lib/scope";
import type { PosDraft, PosSettingsInput } from "@/lib/validations/pos";
import { ensureSession } from "@/services/dining-session.service";
import { LOYALTY_DISCOUNT_PERCENT, LOYALTY_REWARD_THRESHOLD } from "@/services/guest.service";
import { syncOrderStock } from "@/services/inventory/order-stock.service";
import { assertCan, isSupervisor, type PosActor } from "./context";

type Tx = Prisma.TransactionClient;

export const LOYALTY_POINTS_PER_ORDER = 10;

/** Turns cart choices into order lines priced from the menu. Prices sent by a browser are never used. */
async function priceItems(tx: Tx, restaurantId: string, items: PosDraft["items"]) {
  const [dishes, combos] = await Promise.all([
    tx.menuItem.findMany({
      where: { restaurantId, id: { in: items.flatMap((i) => i.menuItemId ?? []) } },
      include: { variants: true, modifiers: true },
    }),
    tx.comboDeal.findMany({ where: { restaurantId, id: { in: items.flatMap((i) => i.comboDealId ?? []) }, isActive: true } }),
  ]);
  const now = new Date();

  return items.map((item) => {
    const line = { quantity: item.quantity, notes: item.notes || null };
    if (item.comboDealId) {
      const combo = combos.find((c) => c.id === item.comboDealId);
      if (!combo || (combo.validFrom && combo.validFrom > now) || (combo.validUntil && combo.validUntil < now)) {
        throw new ConflictError("A combo in the cart is no longer on offer.");
      }
      return { ...line, comboDealId: combo.id, nameSnapshot: combo.name, unitPrice: Number(combo.comboPrice) };
    }

    const dish = dishes.find((d) => d.id === item.menuItemId);
    if (!dish) throw new ConflictError("A dish in the cart is no longer on the menu.");
    if (!dish.isAvailable) throw new ConflictError(`${dish.name} is sold out.`);
    const priced = priceDish(
      {
        name: dish.name,
        basePrice: Number(dish.basePrice),
        variants: dish.variants.map((v) => ({ ...v, priceDelta: Number(v.priceDelta) })),
        modifiers: dish.modifiers.map((m) => ({ ...m, priceDelta: Number(m.priceDelta) })),
      },
      item.variantId,
      item.modifierIds,
    );
    return {
      ...line,
      menuItemId: dish.id,
      kitchenStationId: dish.kitchenStationId,
      nameSnapshot: dish.name,
      unitPrice: priced.unitPrice,
      selectedVariant: priced.variant ?? undefined,
      selectedModifiers: priced.modifiers.length ? priced.modifiers : undefined,
    };
  });
}

function assertDiscountAllowed(actor: PosActor, settings: PosSettingsInput, subtotal: number, amount: number, reason: string) {
  assertCan(actor, "payments.discount");
  if (reason.length < 3) throw new AppError("Give a reason for the discount.", 400);
  const percent = subtotal ? (amount / subtotal) * 100 : 0;
  if (percent > settings.maxDiscountPercent + 0.001 && !isSupervisor(actor)) {
    throw new AppError(`Discounts above ${settings.maxDiscountPercent}% need a manager.`, 403, "APPROVAL_REQUIRED");
  }
}

async function deliveryCharge(tx: Tx, restaurantId: string, subtotal: number) {
  const settings = await tx.deliverySettings.findUnique({ where: { restaurantId } });
  const minimum = Number(settings?.minOrderAmount ?? 0);
  if (subtotal < minimum) throw new AppError(`Delivery needs an order of at least ${minimum}.`, 400, "MIN_ORDER_NOT_MET");
  const free = settings?.freeDeliveryThreshold ? Number(settings.freeDeliveryThreshold) : null;
  return {
    fee: free !== null && subtotal >= free ? 0 : Number(settings?.defaultFee ?? 0),
    minutes: settings?.estimatedMinutes ?? 35,
  };
}

async function resolveTable(tx: Tx, actor: PosActor, tableId: string | null | undefined, openedById: string | null) {
  if (!tableId) throw new AppError("Choose a table for a dine-in order.", 400, "TABLE_REQUIRED");
  const table = await tx.table.findFirst({
    where: { id: tableId, restaurantId: actor.restaurantId, isActive: true, AND: tableScope(actor) },
    select: { id: true },
  });
  if (!table) throw new NotFoundError("Table not found, or it is not one of yours.");
  const { tableAccessMode } = await tx.restaurant.findUniqueOrThrow({
    where: { id: actor.restaurantId },
    select: { tableAccessMode: true },
  });
  const visit = await ensureSession(tx, { restaurantId: actor.restaurantId, tableId, mode: tableAccessMode, openedById });
  return { tableId, diningSessionId: visit.id };
}

/** Creates the order, routes it to the kitchen and reserves its stock, all in the caller's transaction. */
export async function createOrder(
  tx: Tx,
  actor: PosActor,
  draft: PosDraft,
  context: { orderNumber: string; actorId: string | null; settings: PosSettingsInput; handOver: boolean },
) {
  assertCan(actor, "orders.create");
  const restaurantId = actor.restaurantId;
  const restaurant = await tx.restaurant.findUniqueOrThrow({
    where: { id: restaurantId },
    select: { taxRate: true, serviceChargeRate: true },
  });

  const customer = draft.customerId
    ? await tx.customer.findFirst({ where: { id: draft.customerId, restaurantId } })
    : null;
  if (draft.customerId && !customer) throw new NotFoundError("Customer not found.");

  let lines;
  try {
    lines = await priceItems(tx, restaurantId, draft.items);
  } catch (error) {
    if (error instanceof OptionError) throw new AppError(error.message, 400, "INVALID_OPTIONS");
    throw error;
  }

  if (draft.redeemReward) {
    assertCan(actor, "customers.loyalty", "payments.discount");
    if (!customer) throw new AppError("Choose a customer to redeem points.", 400);
    // Conditional update: two terminals cannot spend the same points.
    const spent = await tx.customer.updateMany({
      where: { id: customer.id, loyaltyPoints: { gte: LOYALTY_REWARD_THRESHOLD } },
      data: { loyaltyPoints: { decrement: LOYALTY_REWARD_THRESHOLD } },
    });
    if (!spent.count) throw new ConflictError(`Redeeming needs ${LOYALTY_REWARD_THRESHOLD} points.`);
  }

  const isDelivery = draft.orderType === "DELIVERY";
  if (isDelivery && (!draft.deliveryPhone || !draft.deliveryAddress)) {
    throw new AppError("Delivery needs a phone number and an address.", 400);
  }
  const subtotal = posTotals({ lines, taxRate: 0, serviceRate: 0 }).subtotal;
  const delivery = isDelivery ? await deliveryCharge(tx, restaurantId, subtotal) : null;
  const totals = posTotals({
    lines,
    discount: draft.discount,
    loyaltyPercent: draft.redeemReward ? LOYALTY_DISCOUNT_PERCENT : 0,
    taxRate: Number(restaurant.taxRate),
    serviceRate: draft.orderType === "TAKEAWAY" ? 0 : Number(restaurant.serviceChargeRate),
    deliveryFee: delivery?.fee,
  });
  if (totals.manualDiscount > 0) {
    assertDiscountAllowed(actor, context.settings, totals.subtotal, totals.manualDiscount, draft.discount?.reason ?? "");
  }

  const seat =
    draft.orderType === "DINE_IN"
      ? await resolveTable(tx, actor, draft.tableId, context.actorId)
      : { tableId: null, diningSessionId: null };
  const now = new Date();
  const served = context.handOver && draft.orderType === "TAKEAWAY";
  const guestName = draft.guestName || customer?.name || "Walk-in Guest";
  const notes = [draft.notes, totals.manualDiscount > 0 ? `Discount: ${draft.discount!.reason}` : ""]
    .filter(Boolean)
    .join(" | ");

  const order = await tx.order.create({
    data: {
      ...seat,
      restaurantId,
      customerId: customer?.id ?? null,
      orderNumber: context.orderNumber,
      orderType: draft.orderType,
      guestName,
      guestEmail: draft.guestEmail || customer?.email || null,
      deliveryPhone: isDelivery ? draft.deliveryPhone : null,
      deliveryAddress: isDelivery ? draft.deliveryAddress : null,
      deliveryFee: totals.deliveryFee,
      status: served ? "SERVED" : "APPROVED",
      approvedById: context.actorId,
      approvedAt: now,
      servedAt: served ? now : null,
      subtotal: totals.subtotal,
      discountAmount: totals.discount,
      taxAmount: totals.tax,
      serviceCharge: totals.serviceCharge,
      totalAmount: totals.total,
      notes: notes || null,
      items: { create: lines.map((line) => ({ ...line, status: served ? ("SERVED" as const) : ("PENDING" as const) })) },
    },
  });

  if (delivery) {
    const code = `DEL-${context.orderNumber.slice(4)}`;
    await tx.delivery.create({
      data: {
        restaurantId,
        orderId: order.id,
        deliveryCode: code,
        customerName: guestName,
        customerPhone: draft.deliveryPhone,
        deliveryAddress: draft.deliveryAddress,
        orderAmount: totals.subtotal,
        deliveryFee: totals.deliveryFee,
        paymentMethod: "CASH",
        paymentStatus: "PENDING",
        status: "PENDING",
        estimatedMinutes: delivery.minutes,
        estimatedDeliveryAt: new Date(now.getTime() + delivery.minutes * 60_000),
        statusHistory: { create: { status: "PENDING", note: "Created at the counter", changedBy: context.actorId } },
      },
    });
  }

  if (customer) await recordLoyalty(tx, restaurantId, customer.id, order, draft.redeemReward);
  await syncOrderStock(tx, order.id);
  return order;
}

async function recordLoyalty(
  tx: Tx,
  restaurantId: string,
  customerId: string,
  order: { id: string; orderNumber: string },
  redeemed: boolean,
) {
  const entry = { restaurantId, customerId, orderId: order.id };
  await tx.loyaltyTransaction.createMany({
    data: [
      ...(redeemed
        ? [{ ...entry, pointsDelta: -LOYALTY_REWARD_THRESHOLD, reason: `Redeemed on ${order.orderNumber}` }]
        : []),
      { ...entry, pointsDelta: LOYALTY_POINTS_PER_ORDER, reason: `Earned on order ${order.orderNumber}` },
    ],
  });
  await tx.customer.update({
    where: { id: customerId },
    data: { loyaltyPoints: { increment: LOYALTY_POINTS_PER_ORDER }, totalVisits: { increment: 1 } },
  });
}

/** Undoes an order's points. Running it twice changes nothing, because the first run nets to zero. */
export async function reverseLoyalty(tx: Tx, orderId: string) {
  const entries = await tx.loyaltyTransaction.findMany({ where: { orderId } });
  const net = entries.reduce((sum, e) => sum + e.pointsDelta, 0);
  if (!net) return;
  const { restaurantId, customerId } = entries[0];
  const { loyaltyPoints } = await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
  await tx.customer.update({ where: { id: customerId }, data: { loyaltyPoints: Math.max(0, loyaltyPoints - net) } });
  await tx.loyaltyTransaction.create({
    data: { restaurantId, customerId, orderId, pointsDelta: -net, reason: "Reversed after cancellation or refund" },
  });
}
