import "server-only";
import type { OrderStatus, PaymentMethod } from "@prisma/client";
import { z } from "zod";
import { can } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { canMoveLeg, FAILURE_REASONS, TRAVELLING, type FailureReason, type Leg } from "@/lib/delivery/stages";
import { PAYMENT_METHODS } from "@/lib/delivery/settings";
import { AppError, ConflictError, ForbiddenError } from "@/lib/errors";
import { sumMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import type { TenantSession } from "@/types";
import { endAlerts, raiseAlerts } from "@/services/cx/alert.service";
import { settleOrder } from "@/services/dining-session.service";
import { syncOrderStock } from "@/services/inventory/order-stock.service";
import { amountDue, collectCash, creditDelivery, creditFailedTrip } from "./cash.service";
import { readRules, type DeliveryRules } from "./config.service";
import { checkCode, CODE_PROBLEM, dropCode, issueCode, spendCode } from "./confirm.service";
import { assignIn, endAssignments, unassign } from "./dispatch.service";
import { applyChange, lockDelivery, note, saveAt, type Actor, type LockedDelivery, type Tx } from "./job.service";
import { deliverySoon } from "./soon";

export type Viewer = TenantSession & { restaurantId: string };

const reason = z.string().trim().max(300);
const need = reason.min(3, "Please give a reason.");

export const deliverInput = z.object({
  code: z.string().trim().regex(/^\d{6}$/, "The code has six digits.").optional(),
  recipient: z.string().trim().max(120).optional(),
  /** Cash the customer handed over, before change. */
  cashReceived: z.coerce.number().min(0).max(10_000_000).optional(),
  tip: z.coerce.number().min(0).max(1_000_000).default(0),
  /** Why the food was handed over without payment. */
  unpaidReason: reason.optional(),
});
export type DeliverInput = z.infer<typeof deliverInput>;

const orderNo = (d: LockedDelivery) => d.order.orderNumber;
const ordersPage = (id: string) => `/dashboard/delivery?tab=orders&open=${id}`;

function assertLeg(d: LockedDelivery, to: Leg) {
  if (d.order.status === "CANCELLED") throw new ConflictError("This order was cancelled.");
  if (!canMoveLeg(d.job.leg as Leg, to)) throw new ConflictError("This step does not fit the delivery any more. Refresh and try again.");
}

const alertManagers = (tx: Tx, d: LockedDelivery, key: string, title: string, message: string, severity: "urgent" | "warning" = "urgent") =>
  raiseAlerts(d.restaurantId, [{ key, audience: ["MANAGEMENT", "OWNER"], severity, contextId: `delivery:${d.id}`, href: ordersPage(d.id), title, message }], tx);

export async function arriveAtRestaurant(tx: Tx, d: LockedDelivery, actor: Actor) {
  assertLeg(d, "PICKED_UP");
  if (d.job.riderStep !== "ACCEPTED") throw new ConflictError("Accept this order first.");
  return applyChange(tx, d, { kind: "AT_RESTAURANT", actor, message: `${d.rider?.name ?? "Rider"} is at the restaurant`, job: { riderStep: "AT_RESTAURANT", arrivedAt: new Date() } });
}

export async function pickUp(tx: Tx, d: LockedDelivery, actor: Actor, rules: DeliveryRules) {
  assertLeg(d, "PICKED_UP");
  if (!d.riderId || !["ACCEPTED", "AT_RESTAURANT"].includes(d.job.riderStep)) throw new ConflictError("A rider must accept this order before picking it up.");
  if (d.order.status !== "READY") throw new ConflictError("The kitchen has not marked this food as ready yet.");
  await issueCode(tx, d, rules.settings);
  const now = new Date();
  return applyChange(tx, d, { kind: "PICKED_UP", actor, message: "Food picked up", job: { leg: "PICKED_UP", pickedUpAt: now, arrivedAt: d.job.arrivedAt ?? now } });
}

export async function depart(tx: Tx, d: LockedDelivery, actor: Actor) {
  assertLeg(d, "ON_THE_WAY");
  return applyChange(tx, d, { kind: "ON_THE_WAY", actor, message: "On the way to the customer", job: { leg: "ON_THE_WAY", departedAt: new Date() } });
}

export async function almostThere(tx: Tx, d: LockedDelivery, actor: Actor) {
  assertLeg(d, "ARRIVING");
  return applyChange(tx, d, { kind: "ARRIVING", actor, message: "Arriving soon", job: { leg: "ARRIVING", arrivingAt: new Date() } });
}

interface Confirmation { how: "CODE" | "OVERRIDE" | "EMPLOYEE"; reason?: string }

/** Handing over the food and taking the money are recorded together but stay two separate facts. */
async function complete(tx: Tx, d: LockedDelivery, actor: Actor, rules: DeliveryRules, input: DeliverInput, confirmation: Confirmation) {
  assertLeg(d, "DELIVERED");
  const { restaurantId } = d;
  if (confirmation.how === "CODE") await spendCode(tx, d.id, input.code!);
  else await dropCode(tx, d.id);
  if (confirmation.how !== "OVERRIDE" && rules.settings.confirm.proof !== "NONE") {
    const kind = rules.settings.confirm.proof;
    if (!(await tx.deliveryProof.count({ where: { deliveryId: d.id, kind } }))) {
      throw new AppError(kind === "PHOTO" ? "Take a photo of the delivery first." : "Ask the customer to sign first.", 400, "PROOF_NEEDED");
    }
  }

  const now = new Date();
  const due = await amountDue(tx, d);
  const cash = due > 0 && d.paymentMethod === "CASH";
  let collected = null;
  if (cash && input.cashReceived !== undefined) collected = await collectCash(tx, d, input.cashReceived, input.tip, actor);
  else if (cash && !input.unpaidReason) throw new AppError(`Enter the cash you received. The customer owes ${rules.money(due)}.`, 400, "CASH_NEEDED");
  else if (due > 0) {
    await alertManagers(tx, d, `delivery-unpaid:${d.id}`, "Delivered but not paid", `Order ${orderNo(d)}: ${rules.money(due)} is still open.${input.unpaidReason ? ` ${input.unpaidReason}` : ""}`);
  }

  await tx.order.update({ where: { id: d.orderId }, data: { status: "SERVED", servedAt: now } });
  await tx.orderItem.updateMany({ where: { orderId: d.orderId }, data: { status: "SERVED" } });
  await syncOrderStock(tx, d.orderId);
  await settleOrder(tx, d.orderId);
  await endAssignments(tx, d.id, "DONE");
  const after = await applyChange(tx, d, {
    kind: "DELIVERED", actor, message: "Delivered", reason: confirmation.reason ?? input.unpaidReason,
    data: { confirmation: confirmation.how, ...(collected ? { cash: collected } : { due }) },
    delivery: { actualDeliveryAt: now, ...(collected || due === 0 ? { paymentStatus: "SUCCEEDED" } : {}) },
    job: { leg: "DELIVERED", deliveredAt: now, closedAt: now, trackingEndsAt: now, confirmation: confirmation.how, recipient: input.recipient || null, stopOrder: 0 },
  });
  await creditDelivery(tx, after, rules.settings);
  await endAlerts(restaurantId, { contextId: `delivery:${d.id}` }, tx);
  return after;
}

export async function deliver(restaurantId: string, deliveryId: string, actor: Actor, input: DeliverInput, override?: { reason: string }) {
  const rules = await readRules(restaurantId);
  let confirmation: Confirmation = { how: "EMPLOYEE" };
  if (override) confirmation = { how: "OVERRIDE", reason: override.reason };
  else if (rules.settings.confirm.code) {
    // Only the rider who holds this delivery may use up the customer's tries.
    const mine = await prisma.delivery.count({ where: { id: deliveryId, restaurantId, ...(actor.riderId ? { riderId: actor.riderId } : {}), job: { leg: { in: ["ON_THE_WAY", "ARRIVING"] } } } });
    if (!mine) throw new ConflictError("This delivery is not on its way any more. Refresh and try again.");
    if (!input.code) throw new AppError("Ask the customer for their delivery code.", 400, "CODE_NEEDED");
    const result = await checkCode(deliveryId, input.code, rules.settings);
    if (result !== "OK") throw new AppError(CODE_PROBLEM[result], result === "LOCKED" ? 423 : 400, `CODE_${result}`);
    confirmation = { how: "CODE" };
  }
  return saveAt(async (tx) => {
    const d = await lockDelivery(tx, restaurantId, deliveryId);
    assertMine(d, actor);
    return complete(tx, d, actor, rules, input, confirmation);
  });
}

/** Cash taken after a delivery was handed over unpaid. */
export async function collectLater(restaurantId: string, deliveryId: string, actor: Actor, received: number, tip: number) {
  const rules = await readRules(restaurantId);
  return saveAt(async (tx) => {
    const d = await lockDelivery(tx, restaurantId, deliveryId);
    assertMine(d, actor);
    if (d.job.leg !== "DELIVERED") throw new ConflictError("Record the cash together with the delivery.");
    const cash = await collectCash(tx, d, received, tip, actor);
    await settleOrder(tx, d.orderId);
    await tx.delivery.update({ where: { id: d.id }, data: { paymentStatus: "SUCCEEDED" } });
    await creditDelivery(tx, d, rules.settings);
    await note(tx, d, { kind: "CASH", message: `Cash recorded: ${rules.money(cash.due)}`, actor, data: { cash } });
    await endAlerts(restaurantId, { contextId: `delivery:${d.id}` }, tx);
  });
}

export async function fail(tx: Tx, d: LockedDelivery, actor: Actor, rules: DeliveryRules, why: FailureReason, text: string) {
  assertLeg(d, "FAILED");
  const after = await applyChange(tx, d, {
    kind: "FAILED", actor, message: "Delivery failed", reason: [FAILURE_REASONS[why], text].filter(Boolean).join(": "),
    job: { leg: "FAILED", failedAt: new Date(), failureReason: why, failureNote: text || null, resolution: null },
  });
  await dropCode(tx, d.id);
  await creditFailedTrip(tx, d, rules.settings);
  await alertManagers(tx, d, `delivery-failed:${d.id}:${d.job.redeliveries}`, "A delivery failed", `Order ${orderNo(d)}: ${FAILURE_REASONS[why]}. Decide what happens next.`);
  return after;
}

export async function headBack(tx: Tx, d: LockedDelivery, actor: Actor) {
  assertLeg(d, "RETURNING");
  return applyChange(tx, d, { kind: "RETURNING", actor, message: "Returning to the restaurant", job: { leg: "RETURNING" } });
}

export async function backAtRestaurant(tx: Tx, d: LockedDelivery, actor: Actor) {
  assertLeg(d, "RETURNED");
  await endAssignments(tx, d.id, "DONE");
  return applyChange(tx, d, { kind: "RETURNED", actor, message: "Back at the restaurant", job: { leg: "RETURNED", returnedAt: new Date(), stopOrder: 0 } });
}

const HELP = { REDELIVERY: "asks to try again later", HELP: "needs help", OTHER: "sent a note" } as const;

export async function askManager(tx: Tx, d: LockedDelivery, actor: Actor, kind: keyof typeof HELP, text: string) {
  await note(tx, d, { kind: "RIDER_NOTE", message: `${actor.name} ${HELP[kind]}`, reason: text, actor });
  await alertManagers(tx, d, `delivery-note:${d.id}:${kind}:${Date.now()}`, `${actor.name} ${HELP[kind]}`, `Order ${orderNo(d)}: ${text}`, kind === "HELP" ? "urgent" : "warning");
  return d;
}

export function assertMine(d: LockedDelivery, actor: Actor) {
  if (actor.riderId && d.riderId !== actor.riderId) throw new ForbiddenError("This delivery is not assigned to you.");
}

/** What was cooked is lost. It never goes back to stock, so only the loss is written down. */
export async function recordFoodLoss(tx: Tx, d: LockedDelivery, actor: Actor) {
  if (await tx.wastage.count({ where: { orderId: d.orderId, reason: "Customer Return" } })) return 0;
  const used = await tx.orderStock.findMany({ where: { orderId: d.orderId, state: "CONSUMED" } });
  const lines = new Map<string, number>();
  for (const row of used) for (const line of row.lines as unknown as { ingredientId: string; quantity: number }[]) lines.set(line.ingredientId, (lines.get(line.ingredientId) ?? 0) + line.quantity);
  if (!lines.size) return 0;
  const items = await tx.ingredient.findMany({ where: { restaurantId: d.restaurantId, id: { in: [...lines.keys()] } }, select: { id: true, averageCost: true } });
  await tx.wastage.createMany({
    data: items.map((i) => ({
      restaurantId: d.restaurantId, ingredientId: i.id, orderId: d.orderId, quantity: lines.get(i.id)!, cost: Math.round(lines.get(i.id)! * Number(i.averageCost) * 100) / 100,
      reason: "Customer Return", alreadyConsumed: true, notes: `Delivery ${d.deliveryCode} came back`, userName: actor.name,
    })),
  });
  return items.length;
}

async function redeliver(tx: Tx, d: LockedDelivery, actor: Actor, rules: DeliveryRules, riderId: string | undefined, why: string) {
  assertLeg(d, "WAITING");
  const sameRider = !!d.riderId && (!riderId || riderId === d.riderId);
  if (!sameRider) await endAssignments(tx, d.id, "REPLACED");
  const again = await applyChange(tx, d, {
    kind: "REDELIVERY", actor, message: "Another delivery attempt was approved", reason: why,
    delivery: sameRider ? {} : { riderId: null },
    job: {
      leg: "WAITING", riderStep: sameRider ? "ACCEPTED" : "NONE", redeliveries: { increment: 1 }, resolution: "REDELIVER", failedAt: null, returnedAt: null, pickedUpAt: null,
      departedAt: null, arrivingAt: null, arrivedAt: null, closedAt: null, autoTriedAt: null,
    },
  });
  if (sameRider && !(await tx.deliveryAssignment.count({ where: { deliveryId: d.id, status: "ACCEPTED" } }))) {
    await tx.deliveryAssignment.create({ data: { restaurantId: d.restaurantId, deliveryId: d.id, riderId: d.riderId!, status: "ACCEPTED", respondedAt: new Date(), assignedBy: actor.name, assignedById: actor.id, reason: "Same rider tries again" } });
  }
  return riderId && !sameRider ? assignIn(tx, again, riderId, actor, rules, { force: true }) : again;
}

/** Ends a failed or returned delivery. The order is cancelled, and paid money still needs its own refund. */
async function closeFailed(tx: Tx, d: LockedDelivery, actor: Actor, why: string, wastage: boolean) {
  if (!["FAILED", "RETURNED"].includes(d.job.leg) || d.job.closedAt) throw new ConflictError("Only a failed or returned delivery can be closed.");
  if (wastage) await recordFoodLoss(tx, d, actor);
  await tx.order.update({ where: { id: d.orderId }, data: { status: "CANCELLED" } });
  await syncOrderStock(tx, d.orderId);
  const { syncOrderLoyalty } = await import("@/services/loyalty/order-loyalty.service");
  await syncOrderLoyalty(tx, d.orderId);
  await endAssignments(tx, d.id, "DONE");
  const now = new Date();
  const after = await applyChange(tx, d, { kind: "CLOSED", actor, message: wastage ? "Closed and recorded as wastage" : "Closed", reason: why, job: { closedAt: now, trackingEndsAt: now, resolution: wastage ? "WASTAGE" : "CLOSED", stopOrder: 0 } });
  await endAlerts(d.restaurantId, { contextId: `delivery:${d.id}` }, tx);
  return after;
}

/** Keeps the delivery in step when the order changes in the kitchen, at the till or on the Orders page. */
export async function followOrder(tx: Tx, restaurantId: string, orderId: string, previous: OrderStatus, actor: Actor, why?: string) {
  const row = await tx.delivery.findUnique({ where: { orderId }, select: { id: true } });
  if (!row) return;
  const now = await lockDelivery(tx, restaurantId, row.id);
  const status = now.order.status;
  if (status === previous || status === "COMPLETED" || status === "SERVED") return;
  const before = { ...now, order: { ...now.order, status: previous } } as LockedDelivery;
  if (status === "CANCELLED") {
    const at = new Date();
    await endAssignments(tx, row.id, "CANCELLED");
    await dropCode(tx, row.id);
    await applyChange(tx, before, {
      kind: "CANCELLED", actor, message: previous === "PENDING_APPROVAL" ? "Order not accepted" : "Order cancelled", reason: why,
      job: { leg: "CANCELLED", closedAt: at, trackingEndsAt: at, stopOrder: 0 },
    });
    await endAlerts(restaurantId, { contextId: `delivery:${row.id}` }, tx);
    return;
  }
  const text = { APPROVED: "Order approved", PREPARING: "The kitchen started cooking", READY: "Food is ready" }[status as string] ?? "Order updated";
  const release = status !== "APPROVED" && before.job.releaseAt && !before.job.releasedAt;
  await applyChange(tx, before, { kind: status, actor, message: text, reason: why, job: release ? { releasedAt: new Date() } : undefined });
}

/** Refuses changes to a delivery order that belong to the rider's steps. */
export async function assertOrderMove(restaurantId: string, orderId: string, next: OrderStatus) {
  const d = await prisma.delivery.findUnique({ where: { orderId }, select: { id: true, job: { select: { leg: true } } } });
  if (!d) return;
  let leg = d.job?.leg as Leg | undefined;
  if (!leg) {
    const { adoptOldDeliveries } = await import("./job.service");
    await adoptOldDeliveries(restaurantId, prisma, d.id);
    leg = (await prisma.deliveryJob.findUnique({ where: { deliveryId: d.id }, select: { leg: true } }))?.leg as Leg | undefined;
  }
  if ((next === "SERVED" || next === "COMPLETED") && leg !== "DELIVERED") throw new ConflictError("A delivery order is finished on the Delivery page, when the rider hands it over.");
  if (next === "CANCELLED" && leg !== "WAITING" && leg !== "CANCELLED") {
    throw new ConflictError(leg && TRAVELLING.includes(leg) ? "The food is already on its way. Record a failed delivery first." : "Close this delivery on the Delivery page instead.");
  }
}

export const staffActionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("reject"), reason: need }),
  z.object({ action: z.literal("preparing") }),
  z.object({ action: z.literal("ready") }),
  z.object({ action: z.literal("assign"), riderId: z.string().min(1), seenRiderId: z.string().nullable().optional(), why: reason.optional(), mode: z.enum(["MANUAL", "SUGGESTED"]).default("MANUAL"), force: z.boolean().default(false) }),
  z.object({ action: z.literal("unassign"), reason: need }),
  z.object({ action: z.literal("accept") }),
  z.object({ action: z.literal("atRestaurant") }),
  z.object({ action: z.literal("pickup") }),
  z.object({ action: z.literal("depart") }),
  z.object({ action: z.literal("arriving") }),
  deliverInput.extend({ action: z.literal("deliver"), override: need }),
  z.object({ action: z.literal("collect"), cashReceived: z.coerce.number().min(0).max(10_000_000), tip: z.coerce.number().min(0).default(0) }),
  z.object({ action: z.literal("fail"), why: z.enum(Object.keys(FAILURE_REASONS) as [FailureReason, ...FailureReason[]]), note: reason.default("") }),
  z.object({ action: z.literal("return"), reason: reason.default("") }),
  z.object({ action: z.literal("returned") }),
  z.object({ action: z.literal("redeliver"), riderId: z.string().optional(), reason: need }),
  z.object({ action: z.literal("close"), reason: need, wastage: z.boolean().default(false) }),
  z.object({ action: z.literal("wastage") }),
  z.object({ action: z.literal("cancel"), reason: need }),
  z.object({ action: z.literal("refund"), reason: need }),
  z.object({ action: z.literal("pack"), checks: z.array(z.string().max(160)).max(40) }),
  z.object({ action: z.literal("delay"), minutes: z.coerce.number().int().min(5).max(240), reason: need }),
  z.object({ action: z.literal("reschedule"), scheduledFor: z.iso.datetime() }),
  z.object({ action: z.literal("payment"), method: z.enum(PAYMENT_METHODS) }),
  z.object({ action: z.literal("note"), note: need }),
]);
export type StaffAction = z.infer<typeof staffActionInput>;

const ORDER_MOVES = { approve: "APPROVED", reject: "CANCELLED", preparing: "PREPARING", ready: "READY", cancel: "CANCELLED" } as const;

/** Returns every successful payment of an order through the normal refund rules, each at most once. */
async function refundOrder(viewer: Viewer, deliveryId: string, why: string) {
  if (!can(viewer, "payments.refund")) throw new ForbiddenError("Your role cannot refund payments.");
  const d = await prisma.delivery.findFirst({ where: { id: deliveryId, restaurantId: viewer.restaurantId }, include: { job: true, order: { include: { payments: { where: { status: "SUCCEEDED" } } } } } });
  if (!d?.order.payments.length) throw new ConflictError("There is no payment to refund.");
  if (d.job?.leg !== "DELIVERED" && d.order.status !== "CANCELLED") throw new ConflictError("Cancel or close this delivery before refunding it.");
  const { refundPayment } = await import("@/services/pos/sale.service");
  for (const payment of d.order.payments) await refundPayment(viewer, payment.id, why);
  const amount = sumMoney(d.order.payments.map((p) => p.totalPaid));
  await note(prisma, d, { kind: "REFUNDED", message: `Refund recorded: ${amount}`, reason: why, actor: { id: viewer.userId, name: viewer.name } });
}

async function reschedule(viewer: Viewer, deliveryId: string, from: Date, actor: Actor) {
  const { planSchedule, takenSlots } = await import("./quote.service");
  const rules = await readRules(viewer.restaurantId);
  await saveAt(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`slots:${viewer.restaurantId}`}))`;
    const d = await lockDelivery(tx, viewer.restaurantId, deliveryId);
    if (!d.job.scheduledFor || d.job.leg !== "WAITING" || !["PENDING_APPROVAL", "APPROVED"].includes(d.order.status)) throw new ConflictError("Only a scheduled order that is not being cooked can move to another time.");
    const plan = planSchedule(rules, from, d.job.travelMinutes);
    const taken = (await takenSlots(viewer.restaurantId, plan.from, new Date(plan.from.getTime() + 1), tx)).get(plan.from.getTime()) ?? 0;
    if (taken >= rules.settings.schedule.perSlot && plan.from.getTime() !== d.job.scheduledFor.getTime()) throw new ConflictError("This time is full. Choose another one.");
    await applyChange(tx, d, {
      kind: "RESCHEDULED", actor, message: "Moved to another time", data: { from: d.job.scheduledFor, to: plan.from },
      delivery: { estimatedDeliveryAt: plan.to },
      job: { scheduledFor: plan.from, scheduledTo: plan.to, releaseAt: plan.kitchenAt, releasedAt: null, promisedFrom: plan.from, promisedTo: plan.to, etaFrom: plan.from, etaTo: plan.to },
    });
  });
}

/** Everything a dispatcher or manager can do with a delivery. */
export async function staffAction(viewer: Viewer, deliveryId: string, input: StaffAction) {
  const { restaurantId } = viewer;
  const actor: Actor = { id: viewer.userId, name: viewer.name };
  const manage = () => { if (!can(viewer, "delivery.manage")) throw new ForbiddenError("Your role cannot manage deliveries."); };
  const senior = () => { if (!can(viewer, "delivery.approve")) throw new ForbiddenError("A manager must decide this."); };

  if (input.action in ORDER_MOVES) {
    const d = await prisma.delivery.findFirst({ where: { id: deliveryId, restaurantId }, select: { orderId: true } });
    if (!d) throw new ConflictError("Delivery not found.");
    const { updateOrderStatus } = await import("@/services/operations.service");
    await updateOrderStatus(viewer, d.orderId, ORDER_MOVES[input.action as keyof typeof ORDER_MOVES], "reason" in input ? input.reason : undefined);
    return;
  }
  if (input.action === "refund") return refundOrder(viewer, deliveryId, input.reason);
  manage();
  if (input.action === "reschedule") return reschedule(viewer, deliveryId, new Date(input.scheduledFor), actor);
  if (input.action === "collect") return void (await collectLater(restaurantId, deliveryId, actor, input.cashReceived, input.tip));
  if (input.action === "deliver") {
    const { settings } = await readRules(restaurantId);
    if (settings.confirm.code || settings.confirm.proof !== "NONE") {
      senior();
      if (!settings.confirm.managerOverride) throw new ForbiddenError("Confirming without the customer's code is switched off in Settings.");
    }
    await deliver(restaurantId, deliveryId, actor, input, { reason: input.override });
    return;
  }

  const rules = await readRules(restaurantId);
  await saveAt(async (tx) => {
    const d = await lockDelivery(tx, restaurantId, deliveryId);
    switch (input.action) {
      case "assign":
        if (input.force) senior();
        await assignIn(tx, d, input.riderId, actor, rules, input);
        break;
      case "unassign":
        if (d.job.leg !== "WAITING" || !d.riderId) throw new ConflictError("There is no rider to take off this order.");
        await unassign(tx, d, "REPLACED", actor, `${d.rider?.name ?? "Rider"} was taken off`, input.reason);
        break;
      case "accept":
        if (d.job.riderStep !== "OFFERED") throw new ConflictError("There is no open offer.");
        await tx.deliveryAssignment.updateMany({ where: { deliveryId, status: "OFFERED" }, data: { status: "ACCEPTED", respondedAt: new Date(), note: `Confirmed by ${viewer.name}` } });
        await applyChange(tx, d, { kind: "ACCEPTED", actor, message: `${d.rider?.name ?? "Rider"} accepted by phone`, job: { riderStep: "ACCEPTED", acceptedAt: new Date() } });
        break;
      case "atRestaurant": await arriveAtRestaurant(tx, d, actor); break;
      case "pickup": await pickUp(tx, d, actor, rules); break;
      case "depart": await depart(tx, d, actor); break;
      case "arriving": await almostThere(tx, d, actor); break;
      case "fail": await fail(tx, d, actor, rules, input.why, input.note); break;
      case "return": await headBack(tx, d, actor); break;
      case "returned": await backAtRestaurant(tx, d, actor); break;
      case "redeliver": senior(); await redeliver(tx, d, actor, rules, input.riderId, input.reason); break;
      case "close": senior(); await closeFailed(tx, d, actor, input.reason, input.wastage); break;
      case "wastage":
        senior();
        if (!["FAILED", "RETURNED"].includes(d.job.leg)) throw new ConflictError("Only food that came back can be recorded here.");
        if (!(await recordFoodLoss(tx, d, actor))) throw new ConflictError("There is nothing to record, or it was already recorded.");
        await note(tx, d, { kind: "WASTAGE", message: "Food recorded as wastage", actor });
        break;
      case "pack":
        if (d.job.leg !== "WAITING") throw new ConflictError("This order has already left.");
        await applyChange(tx, d, { kind: "PACKED", actor, message: "Packing checked", data: { checks: input.checks }, job: { packed: input.checks, packedBy: viewer.name, packedAt: new Date() } });
        break;
      case "delay": {
        if (d.job.closedAt || !d.job.etaTo) throw new ConflictError("This delivery is already finished.");
        const later = (t: Date | null) => new Date(Math.max(Date.now(), (t ?? new Date()).getTime()) + input.minutes * 60_000);
        await applyChange(tx, d, { kind: "DELAYED", actor, message: `Delayed by about ${input.minutes} minutes`, reason: input.reason, job: { etaFrom: later(d.job.etaFrom), etaTo: later(d.job.etaTo), delayNote: input.reason } });
        break;
      }
      case "payment":
        if (!(await amountDue(tx, d))) throw new ConflictError("This order is already paid.");
        await tx.delivery.update({ where: { id: d.id }, data: { paymentMethod: input.method as PaymentMethod } });
        await note(tx, d, { kind: "PAYMENT_METHOD", message: `Payment method changed to ${input.method.toLowerCase().replaceAll("_", " ")}`, actor });
        break;
      case "note": await note(tx, d, { kind: "NOTE", message: "Note", reason: input.note, actor }); break;
    }
    await recordStaffActivitySafe(tx, { restaurantId, userId: viewer.userId, action: `Delivery ${d.deliveryCode}: ${input.action}`, entityType: "Delivery", entityId: d.id });
  });
  deliverySoon(restaurantId);
}

export const riderActionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept") }),
  z.object({ action: z.literal("reject"), reason: need }),
  z.object({ action: z.literal("atRestaurant") }),
  z.object({ action: z.literal("pickup") }),
  z.object({ action: z.literal("depart") }),
  z.object({ action: z.literal("arriving") }),
  deliverInput.extend({ action: z.literal("deliver") }),
  z.object({ action: z.literal("collect"), cashReceived: z.coerce.number().min(0).max(10_000_000), tip: z.coerce.number().min(0).default(0) }),
  z.object({ action: z.literal("fail"), why: z.enum(Object.keys(FAILURE_REASONS) as [FailureReason, ...FailureReason[]]), note: reason.default("") }),
  z.object({ action: z.literal("return") }),
  z.object({ action: z.literal("returned") }),
  z.object({ action: z.literal("ask"), kind: z.enum(["REDELIVERY", "HELP", "OTHER"]), note: need }),
]);
export type RiderAction = z.infer<typeof riderActionInput>;

/** The rider's own steps, only for deliveries assigned to them. */
export async function riderAction(actor: Actor & { riderId: string }, restaurantId: string, deliveryId: string, input: RiderAction) {
  if (input.action === "accept" || input.action === "reject") {
    const { answerOffer } = await import("./dispatch.service");
    await answerOffer(restaurantId, deliveryId, actor, input.action === "accept", "reason" in input ? input.reason : undefined);
  } else if (input.action === "deliver") await deliver(restaurantId, deliveryId, actor, input);
  else if (input.action === "collect") await collectLater(restaurantId, deliveryId, actor, input.cashReceived, input.tip);
  else {
    const rules = await readRules(restaurantId);
    await saveAt(async (tx) => {
      const d = await lockDelivery(tx, restaurantId, deliveryId);
      assertMine(d, actor);
      switch (input.action) {
        case "atRestaurant": return arriveAtRestaurant(tx, d, actor);
        case "pickup": return pickUp(tx, d, actor, rules);
        case "depart": return depart(tx, d, actor);
        case "arriving": return almostThere(tx, d, actor);
        case "fail": return fail(tx, d, actor, rules, input.why, input.note);
        case "return": return headBack(tx, d, actor);
        case "returned": return backAtRestaurant(tx, d, actor);
        case "ask": return askManager(tx, d, actor, input.kind, input.note);
      }
    });
  }
  deliverySoon(restaurantId);
}
