import "server-only";
import type { Prisma } from "@prisma/client";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { toMinor } from "@/lib/finance/money";
import { posTotals } from "@/lib/pos/totals";
import { tableScope } from "@/lib/scope";
import type { PosDraft, PosSettingsInput } from "@/lib/validations/pos";
import { ensureSession } from "@/services/dining-session.service";
import { LOYALTY_DISCOUNT_PERCENT, LOYALTY_REWARD_THRESHOLD } from "@/services/guest.service";
import type { SoldLine } from "@/services/pricing.service";
import { issueOrderNumber } from "@/services/orders/order-number.service";
import { assertChosen, holdBenefits, NOTHING, priceBenefits, priceCart, staffBenefit } from "@/services/loyalty/checkout.service";
import { loyaltyReadyIn } from "@/services/loyalty/ready";
import { syncOrderStock } from "@/services/inventory/order-stock.service";
import { attachPlan, planDelivery, type DeliveryPlan } from "@/services/delivery/order.service";
import type { Ground } from "@/services/delivery/quote.service";
import { assertCan, isSupervisor, type PosActor } from "./context";

type Tx = Prisma.TransactionClient;

export const LOYALTY_POINTS_PER_ORDER = 10;

function assertDiscountAllowed(actor: PosActor, settings: PosSettingsInput, subtotal: number, amount: number, reason: string) {
  assertCan(actor, "payments.discount");
  if (reason.length < 3) throw new AppError("Give a reason for the discount.", 400);
  const percent = subtotal ? (amount / subtotal) * 100 : 0;
  if (percent > settings.maxDiscountPercent + 0.001 && !isSupervisor(actor)) {
    throw new AppError(`Discounts above ${settings.maxDiscountPercent}% need a manager.`, 403, "APPROVAL_REQUIRED");
  }
}

/** Uses zones and distance once they are set up, and the single flat fee before that. */
export async function deliveryCharge(tx: Tx, restaurantId: string, subtotal: number, draft: PosDraft, staffName = "Staff", ground?: Ground | null): Promise<{ fee: number; minutes: number; plan: DeliveryPlan | null }> {
  const plan = await planDelivery(restaurantId, {
    place: { area: draft.deliveryArea ?? "", landmark: "", point: draft.deliveryPoint ?? null, scheduledFor: null }, subtotal, payment: "CASH", staff: { name: staffName, change: draft.deliveryFeeChange },
  }, { ground });
  if (plan) return { fee: plan.fee, minutes: plan.minutes, plan };
  const settings = await tx.deliverySettings.findUnique({ where: { restaurantId } });
  const minimum = Number(settings?.minOrderAmount ?? 0);
  if (subtotal < minimum) throw new AppError(`Delivery needs an order of at least ${minimum}.`, 400, "MIN_ORDER_NOT_MET");
  const free = settings?.freeDeliveryThreshold ? Number(settings.freeDeliveryThreshold) : null;
  return {
    fee: free !== null && subtotal >= free ? 0 : Number(settings?.defaultFee ?? 0),
    minutes: settings?.estimatedMinutes ?? 35,
    plan: null,
  };
}

async function resolveTable(tx: Tx, actor: PosActor, tableId: string | null | undefined, openedById: string | null, openedAt?: Date) {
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
  const visit = await ensureSession(tx, { restaurantId: actor.restaurantId, tableId, mode: tableAccessMode, openedById, openedAt });
  return { tableId, diningSessionId: visit.id };
}

/** How a sale was agreed on a device that had no connection. */
export interface OfflineTerms {
  /** The bill the customer saw. A different one is refused, never charged quietly. */
  total: number;
  /** Prices, tax and fees as sold. Set only when a supervisor accepted them. */
  asSold?: { lines: SoldLine[]; taxRate: number; serviceRate: number; deliveryFee: number };
  takenAt: Date;
  /** Offers need the server, so a sale without them is billed without them. */
  withOffers: boolean;
  note: string;
  acceptTotal?: boolean;
}

/** Two times that travelled over different connections can differ this much and still mean the same moment. */
const SAME_MOMENT_MS = 10_000;

/** Nobody who sat down after the sale may find it on their bill. */
async function tableAtSale(tx: Tx, actor: PosActor, tableId: string | null | undefined, terms: OfflineTerms) {
  const table = tableId ? await tx.table.findFirst({ where: { id: tableId, restaurantId: actor.restaurantId, isActive: true }, select: { number: true, activeSession: { select: { openedAt: true } } } }) : null;
  const moved = !table || (table.activeSession && table.activeSession.openedAt.getTime() > terms.takenAt.getTime() + SAME_MOMENT_MS);
  if (!moved) return true;
  if (terms.asSold) return false;
  throw new AppError(table ? `Other guests are now sitting at table ${table.number}.` : "This table is no longer in use.", 409, "TABLE_CHANGED", { table: table?.number ?? null });
}

/** Creates the order, routes it to the kitchen and reserves its stock, all in the caller's transaction. */
export async function createOrder(
  tx: Tx,
  actor: PosActor,
  draft: PosDraft,
  context: { id: string; actorId: string | null; settings: PosSettingsInput; handOver: boolean; ground: Ground | null; offline?: OfflineTerms },
) {
  assertCan(actor, "orders.create");
  const restaurantId = actor.restaurantId;
  const restaurant = await tx.restaurant.findUniqueOrThrow({
    where: { id: restaurantId },
    select: { taxRate: true, serviceChargeRate: true, timezone: true },
  });

  const customer = draft.customerId
    ? await tx.customer.findFirst({ where: { id: draft.customerId, restaurantId } })
    : null;
  if (draft.customerId && !customer) throw new NotFoundError("Customer not found.");

  const usesLedger = await loyaltyReadyIn(tx);
  if (draft.voucherIds.length || draft.points) {
    assertCan(actor, "customers.loyalty", "payments.discount");
    if (!customer) throw new AppError("Choose a customer to use rewards.", 400);
    if (!draft.identityChecked) throw new AppError(`Check that this is ${customer.name ?? "the customer"} before using their rewards.`, 403, "IDENTITY_NOT_CHECKED");
  }
  const asSold = context.offline?.asSold;
  const { lines } = await priceCart(tx, restaurantId, customer?.id ?? null, draft.voucherIds, draft.items, asSold?.lines);

  if (draft.redeemReward && usesLedger) throw new AppError("Please refresh this screen to use rewards.", 409, "OUTDATED_SCREEN");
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
  const delivery = isDelivery ? await deliveryCharge(tx, restaurantId, subtotal, draft, actor.name ?? "Staff", context.ground) : null;
  const priced = { restaurantId, timezone: restaurant.timezone, channel: draft.orderType, customerId: customer?.id ?? null, lines, deliveryFee: asSold?.deliveryFee ?? delivery?.fee ?? 0, choice: draft };
  const checkout = context.offline && !context.offline.withOffers ? NOTHING(priced) : await priceBenefits(tx, priced, { lock: true });
  assertChosen(checkout, draft.expectedDiscount);
  const totals = posTotals({
    lines,
    ...(usesLedger ? { benefitDiscount: checkout.discount } : {}),
    discount: draft.discount,
    loyaltyPercent: draft.redeemReward ? LOYALTY_DISCOUNT_PERCENT : 0,
    taxRate: asSold?.taxRate ?? Number(restaurant.taxRate),
    serviceRate: draft.orderType !== "DINE_IN" ? 0 : asSold?.serviceRate ?? Number(restaurant.serviceChargeRate),
    deliveryFee: checkout.deliveryFee,
  });
  if (totals.manualDiscount > 0) {
    assertDiscountAllowed(actor, context.settings, totals.subtotal, totals.manualDiscount, draft.discount?.reason ?? "");
  }

  if (context.offline && !context.offline.acceptTotal && toMinor(totals.total) !== toMinor(context.offline.total)) {
    throw new AppError(`The bill is ${totals.total} now, and it was ${context.offline.total} when the order was taken.`, 409, "PRICE_CHANGED", {
      was: context.offline.total, now: totals.total, lines: lines.map((line) => ({ name: line.nameSnapshot, quantity: line.quantity, unitPrice: line.unitPrice })),
    });
  }

  const seat =
    draft.orderType === "DINE_IN" && (!context.offline || (await tableAtSale(tx, actor, draft.tableId, context.offline)))
      ? await resolveTable(tx, actor, draft.tableId, context.actorId, context.offline?.takenAt)
      : { tableId: null, diningSessionId: null };
  const now = new Date();
  const served = context.handOver && draft.orderType === "TAKEAWAY";
  const guestName = draft.guestName || customer?.name || "Walk-in Guest";
  const notes = [context.offline?.note, draft.notes, totals.manualDiscount > 0 ? `Discount: ${draft.discount!.reason}` : ""]
    .filter(Boolean)
    .join(" | ");

  const orderNumber = await issueOrderNumber(tx, restaurantId, context.id);
  const order = await tx.order.create({
    data: {
      id: context.id,
      ...seat,
      restaurantId,
      customerId: customer?.id ?? null,
      orderNumber,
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
    const code = `DEL-${orderNumber.slice(4)}`;
    const created = await tx.delivery.create({
      data: {
        restaurantId,
        orderId: order.id,
        deliveryCode: code,
        customerName: guestName,
        customerPhone: draft.deliveryPhone,
        deliveryAddress: draft.deliveryAddress,
        orderAmount: totals.total - totals.deliveryFee,
        deliveryFee: totals.deliveryFee,
        paymentMethod: "CASH",
        paymentStatus: "PENDING",
        status: "PENDING",
        estimatedMinutes: delivery.minutes,
        estimatedDeliveryAt: new Date(now.getTime() + delivery.minutes * 60_000),
        statusHistory: { create: { status: "PENDING", note: "Created at the counter", changedBy: context.actorId } },
      },
    });
    if (delivery.plan) {
      await attachPlan(tx, created, delivery.plan, { address: { area: draft.deliveryArea, instructions: draft.notes || undefined }, charged: totals.deliveryFee }, { id: context.actorId, name: actor.name ?? "Staff" });
    }
  }

  if (usesLedger) {
    await holdBenefits(tx, order, customer?.id ?? null, { ...checkout, benefits: [...checkout.benefits, ...staffBenefit(totals.manualDiscount, draft.discount?.reason ?? "")] });
    if (customer) await tx.customer.update({ where: { id: customer.id }, data: { totalVisits: { increment: 1 } } });
  } else if (customer) await recordLoyalty(tx, restaurantId, customer.id, order, draft.redeemReward);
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
  if (await loyaltyReadyIn(tx)) return;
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
