import "server-only";
import { Prisma, type ServiceRecovery } from "@prisma/client";
import { z } from "zod";
import { can, isOwner } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { RECOVERY_ACTIONS, recoveryAction } from "@/lib/cx/complaints";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { fromMinor, sumMoney, toMinor } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import type { PosSettingsInput } from "@/lib/validations/pos";
import { settleOrder } from "@/services/dining-session.service";
import { refreshAvailability } from "@/services/inventory/availability.service";
import { orderIdFor } from "@/lib/order-id";
import { issueOrderNumber } from "@/services/orders/order-number.service";
import { syncOrderStock } from "@/services/inventory/order-stock.service";
import { enroll } from "@/services/loyalty/membership.service";
import { loyaltyReady, loyaltyReadyIn } from "@/services/loyalty/ready";
import { issueVoucher } from "@/services/loyalty/voucher.service";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
import { assertDrawerOpen } from "@/services/pos/sale.service";
import { getPosSettings } from "@/services/pos/settings.service";
import { endAlerts, raiseAlerts } from "./alert.service";
import { logEvent, type Viewer } from "./complaint.service";
import { readExperience } from "./settings.service";

type Tx = Prisma.TransactionClient;
const TX = { timeout: 20_000, maxWait: 10_000 };
const id = z.string().min(1).max(60);

export const requestRecoverySchema = z.object({
  type: z.string().refine((t) => RECOVERY_ACTIONS.some((a) => a.type === t), "Choose a recovery."),
  reason: z.string().trim().min(3, "Give a reason.").max(500),
  menuItemId: id.nullish(),
  quantity: z.number().int().min(1).max(10).default(1),
  amount: z.number().positive().max(10_000_000).nullish(),
  percent: z.number().min(1).max(100).nullish(),
  paymentId: id.nullish(),
  assignedToId: id.nullish(),
});

const refundableCents = (payment: { amount: unknown; refunds: { amount: unknown }[] }) =>
  toMinor(payment.amount) - payment.refunds.reduce((sum, r) => sum + toMinor(r.amount), 0);

/** The bill after a further discount, keeping the order's own tax and service rates. */
export function discountedBill(order: { subtotal: unknown; discountAmount: unknown; taxAmount: unknown; serviceCharge: unknown; totalAmount: unknown }, offCents: number) {
  const base = toMinor(order.subtotal) - toMinor(order.discountAmount);
  const [tax, service, total] = [order.taxAmount, order.serviceCharge, order.totalAmount].map(toMinor);
  const off = Math.min(offCents, base);
  const keep = base ? (base - off) / base : 0;
  const nextTax = Math.round(tax * keep);
  const nextService = Math.round(service * keep);
  const nextTotal = total - off - (tax - nextTax) - (service - nextService);
  return {
    change: { discount: off, tax: tax - nextTax, service: service - nextService, total: total - nextTotal },
    data: {
      discountAmount: fromMinor(toMinor(order.discountAmount) + off), taxAmount: fromMinor(nextTax),
      serviceCharge: fromMinor(nextService), totalAmount: fromMinor(nextTotal),
    },
  };
}

const offCents = (recovery: { percent: unknown; value: unknown }, order: { subtotal: unknown; discountAmount: unknown }) =>
  recovery.percent
    ? Math.round(((toMinor(order.subtotal) - toMinor(order.discountAmount)) * Number(recovery.percent)) / 100)
    : toMinor(recovery.value);

export async function requestRecovery(viewer: Viewer, complaintId: string, input: z.infer<typeof requestRecoverySchema>) {
  const { restaurantId } = viewer;
  if (!can(viewer, "complaints.create", "complaints.manage")) throw new ForbiddenError();
  const complaint = await prisma.complaint.findFirst({ where: { id: complaintId, restaurantId } });
  if (!complaint) throw new NotFoundError("Complaint not found.");
  if (!can(viewer, "complaints.view") && ![complaint.createdById, complaint.assignedToId].includes(viewer.userId)) throw new NotFoundError("Complaint not found.");
  const { effect, label } = recoveryAction(input.type)!;

  let value = 0;
  let paymentId: string | null = null;
  if (effect === "FREE_ITEM") {
    const dish = input.menuItemId && (await prisma.menuItem.findFirst({ where: { id: input.menuItemId, restaurantId, isAvailable: true } }));
    if (!dish) throw new AppError("Choose an available dish.", 422, "DISH_REQUIRED");
    value = sumMoney(Array(input.quantity).fill(dish.basePrice));
  } else if (effect !== "NONE") {
    const order = complaint.orderId && (await prisma.order.findFirst({
      where: { id: complaint.orderId, restaurantId },
      include: { payments: { where: { status: "SUCCEEDED" }, include: { refunds: true } } },
    }));
    if (!order) throw new AppError("Link the complaint to an order first.", 422, "ORDER_REQUIRED");
    if (effect === "DISCOUNT") {
      if (input.type === "PERCENT_DISCOUNT" ? !input.percent : !input.amount) throw new AppError("Enter the discount.", 422, "AMOUNT_REQUIRED");
      value = fromMinor(Math.min(offCents({ percent: input.type === "PERCENT_DISCOUNT" ? input.percent : null, value: input.amount ?? 0 }, order), toMinor(order.totalAmount)));
    } else {
      const open = order.payments.filter((p) => refundableCents(p) > 0);
      const payment = input.paymentId ? open.find((p) => p.id === input.paymentId) : open.length === 1 ? open[0] : null;
      if (!payment) throw new AppError(open.length ? "Choose which payment to refund." : "Nothing is left to refund on this order.", 409, "NOT_REFUNDABLE");
      paymentId = payment.id;
      if (input.type === "PARTIAL_REFUND" && !input.amount) throw new AppError("Enter the amount to refund.", 422, "AMOUNT_REQUIRED");
      value = input.type === "FULL_REFUND" ? fromMinor(refundableCents(payment)) : input.amount!;
      if (toMinor(value) > refundableCents(payment)) throw new ConflictError(`At most ${fromMinor(refundableCents(payment))} can be refunded.`);
    }
  }

  const recovery = await prisma.$transaction(async (tx) => {
    const created = await tx.serviceRecovery.create({
      data: {
        restaurantId, complaintId, customerId: complaint.customerId, type: input.type, reason: input.reason, value,
        percent: input.type === "PERCENT_DISCOUNT" ? input.percent : null, menuItemId: effect === "FREE_ITEM" ? input.menuItemId : null,
        quantity: input.quantity, orderId: complaint.orderId, paymentId, assignedToId: input.assignedToId || null,
        requestedById: viewer.userId, requestedByName: viewer.name,
      },
    });
    await logEvent(tx, complaint, { id: viewer.userId, name: viewer.name }, "RECOVERY", `${label} requested: ${input.reason}`, { recoveryId: created.id, value });
    return created;
  }, TX);
  const { complaints: settings } = await readExperience(restaurantId);
  await raiseAlerts(restaurantId, [{
    key: `recovery:${recovery.id}`, audience: value > settings.compensationApprovalLimit ? ["OWNER"] : ["MANAGEMENT"], contextId: recovery.id,
    title: `${label} needs approval`, message: `${complaint.reference}${value ? ` · value ${value}` : ""} · requested by ${viewer.name}`,
    href: `/dashboard/customers/complaints?open=${complaintId}`,
  }]);
  return recovery;
}

function assertMayApprove(viewer: Viewer, recovery: ServiceRecovery, limit: number) {
  if (!can(viewer, "complaints.approve")) throw new ForbiddenError();
  if (isOwner(viewer.role)) return;
  if (Number(recovery.value) > 0 && recovery.requestedById === viewer.userId) throw new ForbiddenError("Someone else must approve compensation you requested.");
  if (Number(recovery.value) > limit) throw new AppError(`Compensation above ${limit} needs the owner's approval.`, 403, "APPROVAL_REQUIRED");
  const { effect } = recoveryAction(recovery.type)!;
  if (effect === "REFUND" && !can(viewer, "payments.refund")) throw new ForbiddenError("Refunds need someone who may approve refunds.");
  if (effect === "DISCOUNT" && !can(viewer, "payments.discount")) throw new ForbiddenError("Discounts need someone who may apply discounts.");
}

/** A free dish is cooked, uses stock and is costed like any other, but is never charged. */
async function serveFreeItem(tx: Tx, recovery: ServiceRecovery) {
  const [complaint, dish] = await Promise.all([
    tx.complaint.findUniqueOrThrow({ where: { id: recovery.complaintId } }),
    tx.menuItem.findFirst({ where: { id: recovery.menuItemId ?? "", restaurantId: recovery.restaurantId } }),
  ]);
  if (!dish?.isAvailable) throw new ConflictError("That dish is not available any more. Reject this and choose another.");
  const visit = complaint.sessionId
    ? await tx.table.findFirst({ where: { activeSessionId: complaint.sessionId }, select: { id: true, activeSessionId: true } })
    : null;
  // A customer who already left gets the dish as a reward to use next time, on any kind of order.
  if (!visit && complaint.customerId && (await loyaltyReadyIn(tx))) {
    await enroll(tx, recovery.restaurantId, complaint.customerId, "RECOVERY");
    await issueVoucher(tx, {
      restaurantId: recovery.restaurantId, customerId: complaint.customerId, key: `recovery:${recovery.id}`, source: "RECOVERY", sourceId: recovery.id,
      name: `Complimentary ${dish.name}`, type: "FREE_DISH", config: { menuItemId: dish.id, quantity: recovery.quantity }, validDays: 60,
    });
    return { status: "APPROVED" };
  }
  const now = new Date();
  const id = orderIdFor("free", recovery.id);
  const order = await tx.order.create({
    data: {
      id, restaurantId: recovery.restaurantId, orderNumber: await issueOrderNumber(tx, recovery.restaurantId, id), orderType: visit ? "DINE_IN" : "TAKEAWAY",
      tableId: visit?.id ?? null, diningSessionId: visit?.activeSessionId ?? null, customerId: complaint.customerId, guestName: complaint.contactName,
      guestKey: visit ? complaint.guestKey : null, status: "APPROVED", approvedAt: now, subtotal: 0, totalAmount: 0, notes: "Complimentary",
      items: { create: { menuItemId: dish.id, kitchenStationId: dish.kitchenStationId, nameSnapshot: dish.name, unitPrice: 0, quantity: recovery.quantity, notes: "Complimentary" } },
    },
  });
  await syncOrderStock(tx, order.id);
  return { resultOrderId: order.id, status: "APPROVED" };
}

async function applyDiscount(tx: Tx, recovery: ServiceRecovery) {
  // Taken before the order, in the same order as the ledger, so a sale is never posted halfway through.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${recovery.restaurantId}))`;
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${recovery.orderId} FOR UPDATE`;
  const order = await tx.order.findUniqueOrThrow({
    where: { id: recovery.orderId! },
    include: { payments: { where: { status: { in: ["SUCCEEDED", "PENDING"] } }, select: { amount: true } } },
  });
  if (order.status === "CANCELLED") throw new ConflictError("This order was cancelled.");
  const bill = discountedBill(order, offCents(recovery, order));
  if (toMinor(bill.data.totalAmount) < toMinor(sumMoney(order.payments.map((p) => p.amount)))) {
    throw new ConflictError("This much of the bill is already paid. Use a refund instead.");
  }
  await tx.order.update({ where: { id: order.id }, data: bill.data });
  await settleOrder(tx, order.id);
  const posted = await tx.journalEntry.count({ where: { restaurantId: recovery.restaurantId, sourceKey: `ORDER:${order.id}` } });
  const change = Object.fromEntries(Object.entries(bill.change).map(([k, v]) => [k, fromMinor(v)]));
  return { status: "COMPLETED", completedAt: new Date(), value: fromMinor(bill.change.total), adjustment: posted ? change : Prisma.JsonNull };
}

/** Records money returned. The till or bank transfer itself is done by a person. */
async function applyRefund(tx: Tx, recovery: ServiceRecovery, by: string, settings: PosSettingsInput) {
  await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${recovery.orderId} FOR UPDATE`;
  const payment = await tx.payment.findUnique({ where: { id: recovery.paymentId ?? "" }, include: { refunds: true } });
  if (payment?.status !== "SUCCEEDED") throw new ConflictError("This payment was already refunded.");
  if (toMinor(recovery.value) > refundableCents(payment)) {
    throw new ConflictError(`Only ${fromMinor(refundableCents(payment))} is left to refund on this payment.`);
  }
  if (payment.method === "CASH") await assertDrawerOpen(tx, recovery.restaurantId, settings);
  await tx.paymentRefund.create({
    data: { restaurantId: recovery.restaurantId, paymentId: payment.id, orderId: payment.orderId, recoveryId: recovery.id, amount: recovery.value, reason: recovery.reason, createdBy: by },
  });
  await syncOrderLoyalty(tx, payment.orderId);
  return { status: "COMPLETED", completedAt: new Date() };
}

export async function reviewRecovery(viewer: Viewer, recoveryId: string, approve: boolean, note: string) {
  const { restaurantId } = viewer;
  const recovery = await prisma.serviceRecovery.findFirst({ where: { id: recoveryId, restaurantId } });
  if (!recovery) throw new NotFoundError("Recovery not found.");
  const { complaints: settings } = await readExperience(restaurantId);
  assertMayApprove(viewer, recovery, settings.compensationApprovalLimit);
  if (!approve && note.length < 3) throw new AppError("Say why it is rejected.", 422, "REASON_REQUIRED");
  const { effect, label } = recoveryAction(recovery.type)!;
  const { settings: pos } = await getPosSettings(restaurantId);

  await prisma.$transaction(async (tx) => {
    // Only one reviewer can move it out of PENDING, so nothing is ever carried out twice.
    const claimed = await tx.serviceRecovery.updateMany({
      where: { id: recoveryId, status: "PENDING" },
      data: { status: approve ? "APPROVED" : "REJECTED", reviewedByName: viewer.name, reviewedAt: new Date(), reviewNote: note || null },
    });
    if (!claimed.count) throw new ConflictError("This recovery was already reviewed.");
    if (approve && effect !== "NONE") {
      const done = effect === "FREE_ITEM" ? await serveFreeItem(tx, recovery)
        : effect === "DISCOUNT" ? await applyDiscount(tx, recovery)
        : await applyRefund(tx, recovery, viewer.name, pos);
      await tx.serviceRecovery.update({ where: { id: recoveryId }, data: done });
    }
    await logEvent(tx, { id: recovery.complaintId, restaurantId }, { id: viewer.userId, name: viewer.name }, "RECOVERY", `${label} ${approve ? "approved" : "rejected"}${note ? `: ${note}` : ""}`, { recoveryId });
    await recordStaffActivitySafe(tx, {
      restaurantId, userId: viewer.userId, action: `${approve ? "Approved" : "Rejected"} ${label.toLowerCase()} (${Number(recovery.value)})`, entityType: "ServiceRecovery", entityId: recoveryId,
    });
  }, TX);
  await endAlerts(restaurantId, { contextId: recoveryId });
  if (approve && effect === "FREE_ITEM") await refreshAvailability(restaurantId);
}

/** Marks an approved action that a person carries out, such as a call or an apology, as done. */
export async function completeRecovery(viewer: Viewer, recoveryId: string) {
  const { restaurantId } = viewer;
  const recovery = await prisma.serviceRecovery.findFirst({ where: { id: recoveryId, restaurantId } });
  if (!recovery || (!can(viewer, "complaints.manage") && recovery.assignedToId !== viewer.userId)) throw new NotFoundError("Recovery not found.");
  if ((await loyaltyReady()) && (await prisma.voucher.count({ where: { restaurantId, key: `recovery:${recoveryId}` } }))) throw new ConflictError("This finishes by itself when the customer uses it.");
  if (recovery.resultOrderId) throw new ConflictError("This finishes by itself when the dish is served.");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.serviceRecovery.updateMany({ where: { id: recoveryId, status: "APPROVED" }, data: { status: "COMPLETED", completedAt: new Date() } });
    if (!count) throw new ConflictError("Only an approved recovery can be completed.");
    await logEvent(tx, { id: recovery.complaintId, restaurantId }, { id: viewer.userId, name: viewer.name }, "RECOVERY", `${recoveryAction(recovery.type)!.label} completed`, { recoveryId });
  }, TX);
}

/** What was given back, for managers and for whoever keeps the books. */
export async function listRecoveries(viewer: Viewer) {
  const rows = await prisma.serviceRecovery.findMany({
    where: { restaurantId: viewer.restaurantId }, orderBy: { createdAt: "desc" }, take: 200, include: { complaint: { select: { reference: true, title: true } } },
  });
  const story = can(viewer, "complaints.view");
  return {
    rows: rows.map((r) => ({
      id: r.id, complaintId: story ? r.complaintId : null, reference: r.complaint.reference, title: story ? r.complaint.title : null,
      type: r.type, label: recoveryAction(r.type)?.label ?? r.type, status: r.status, value: Number(r.value), reason: story ? r.reason : null,
      requestedByName: r.requestedByName, reviewedByName: r.reviewedByName, createdAt: r.createdAt, completedAt: r.completedAt,
    })),
    canApprove: can(viewer, "complaints.approve"),
  };
}
