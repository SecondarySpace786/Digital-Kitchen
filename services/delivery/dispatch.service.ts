import "server-only";
import { rankRiders, type Candidate, type Ranking } from "@/lib/delivery/assignment";
import { pointOf, straightKm } from "@/lib/delivery/geo";
import { RIDER_BUSY, TRAVELLING, type Leg } from "@/lib/delivery/stages";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { startOfZonedDay } from "@/lib/timezone";
import { endAlerts, raiseAlerts } from "@/services/cx/alert.service";
import { amountDue, cashBalances } from "./cash.service";
import { readRules, type DeliveryRules } from "./config.service";
import { activeJobs, applyChange, isHeld, lockDelivery, refreshRider, saveAt, SYSTEM, type Actor, type LockedDelivery, type Tx } from "./job.service";
import { adoptRiders } from "./rider-identity.service";

const ORDERS_PAGE = "/dashboard/delivery?tab=orders";
const RIDER_PAGE = "/dashboard/rider";

/** Everything known about each rider right now, in a handful of queries. */
async function candidates(restaurantId: string, rules: DeliveryRules, deliveryId: string, zoneId: string | null): Promise<Candidate[]> {
  await adoptRiders(restaurantId);
  const { gps, assignment, money } = rules.settings;
  const [riders, jobs, today, refused, cash] = await Promise.all([
    prisma.deliveryRider.findMany({
      where: { restaurantId },
      include: { location: true, profile: { include: { user: { select: { isActive: true, shifts: { where: { clockOutAt: null }, select: { id: true }, take: 1 } } } } } },
    }),
    prisma.deliveryJob.findMany({
      where: { restaurantId, closedAt: null, leg: { in: RIDER_BUSY }, riderStep: { not: "NONE" }, deliveryId: { not: deliveryId }, delivery: { riderId: { not: null }, order: { status: { not: "CANCELLED" } } } },
      select: { leg: true, zoneId: true, delivery: { select: { riderId: true } } },
    }),
    prisma.delivery.groupBy({ by: ["riderId"], where: { restaurantId, riderId: { not: null }, job: { deliveredAt: { gte: startOfZonedDay(new Date(), rules.timezone) } } }, _count: true }),
    prisma.deliveryAssignment.findMany({ where: { deliveryId, status: { in: ["REJECTED", "EXPIRED"] } }, select: { riderId: true } }),
    cashBalances(prisma, restaurantId),
  ]);
  const declined = new Set(refused.map((r) => r.riderId));
  return riders.map((r) => {
    const own = jobs.filter((j) => j.delivery.riderId === r.id);
    const age = r.location ? (Date.now() - r.location.recordedAt.getTime()) / 1000 : null;
    const fresh = age !== null && age < gps.freshSeconds;
    return {
      id: r.id, name: r.name, isActive: r.isActive, status: r.profile?.status ?? "OFFLINE", accountOff: r.profile?.user?.isActive === false,
      onShift: !!r.profile?.user?.shifts.length, activeJobs: own.length, maxActive: r.profile?.maxActive ?? assignment.maxActive,
      pickupKm: fresh && rules.pickup ? straightKm(rules.pickup, { lat: r.location!.lat, lng: r.location!.lng }) : null,
      positionAge: fresh ? "FRESH" as const : age === null ? "NONE" as const : "STALE" as const,
      zoneIds: r.profile?.zoneIds ?? [], vehicle: r.vehicleType, cashHeld: cash.get(r.id) ?? 0,
      cashLimit: r.profile?.cashLimit ? Number(r.profile.cashLimit) : money.cashLimit,
      deliveriesToday: today.find((t) => t.riderId === r.id)?._count ?? 0, refused: declined.has(r.id),
      sameWay: !!zoneId && own.some((j) => j.zoneId === zoneId && !TRAVELLING.includes(j.leg as Leg)),
    };
  });
}

/** Riders for one order, best first, with the reason for each. */
export async function suggestRiders(restaurantId: string, deliveryId: string, options: { automatic?: boolean; rules?: DeliveryRules } = {}): Promise<Ranking> {
  const rules = options.rules ?? (await readRules(restaurantId));
  const delivery = await prisma.delivery.findFirst({ where: { id: deliveryId, restaurantId }, include: { job: true, order: { select: { totalAmount: true } } } });
  if (!delivery) throw new NotFoundError("Delivery not found.");
  const cash = delivery.paymentMethod === "CASH" ? await amountDue(prisma, delivery) : 0;
  return rankRiders(await candidates(restaurantId, rules, deliveryId, delivery.job?.zoneId ?? null), {
    zoneId: delivery.job?.zoneId ?? null, tripKm: delivery.job?.distanceKm ? Number(delivery.job.distanceKm) : null, cash,
    needsShift: !!options.automatic, maxPickupKm: options.automatic ? rules.settings.assignment.maxPickupKm : null,
  });
}

export const endAssignments = (tx: Tx, deliveryId: string, status: "REPLACED" | "CANCELLED" | "DONE", from = ["OFFERED", "ACCEPTED"]) =>
  tx.deliveryAssignment.updateMany({ where: { deliveryId, status: { in: from } }, data: { status, endedAt: new Date() } });

export interface AssignOptions {
  mode?: "MANUAL" | "SUGGESTED" | "AUTO";
  why?: string | null;
  /** The rider the dispatcher saw on screen, so two people cannot overwrite each other. */
  seenRiderId?: string | null;
  /** Lets a manager go over the rider's limits. */
  force?: boolean;
}

/** Gives a delivery to a rider inside a transaction that already holds the delivery. */
export async function assignIn(tx: Tx, before: LockedDelivery, riderId: string, actor: Actor, rules: DeliveryRules, options: AssignOptions = {}) {
  const { restaurantId } = before;
  if (options.seenRiderId !== undefined && (before.riderId ?? null) !== (options.seenRiderId ?? null)) {
    throw new ConflictError(before.rider ? `${before.rider.name} was just assigned to this order. Refresh to see it.` : "This order changed. Refresh to see it.");
  }
  if (before.order.status === "CANCELLED" || before.job.leg !== "WAITING") throw new ConflictError("This order is already on its way or finished.");
  if (before.order.status === "PENDING_APPROVAL") throw new ConflictError("Approve this order before assigning a rider.");
  if (before.riderId === riderId && before.job.riderStep !== "NONE") throw new ConflictError(`${before.rider?.name ?? "This rider"} already has this order.`);

  // Locking the rider stops two orders from both taking the last free place.
  await tx.$queryRaw`SELECT "id" FROM "DeliveryRider" WHERE "id" = ${riderId} FOR UPDATE`;
  const rider = await tx.deliveryRider.findFirst({ where: { id: riderId, restaurantId }, include: { profile: { include: { user: { select: { isActive: true } } } } } });
  if (!rider) throw new NotFoundError("Rider not found.");
  if (!rider.isActive || rider.profile?.user?.isActive === false) throw new ConflictError(`${rider.name} is switched off.`);
  if (!options.force) {
    const limit = rider.profile?.maxActive ?? rules.settings.assignment.maxActive;
    const load = (await activeJobs(tx, riderId)).filter((j) => j.deliveryId !== before.id).length;
    if (load >= limit) throw new AppError(`${rider.name} already has ${load} of ${limit} deliveries.`, 409, "RIDER_FULL");
    const cashLimit = rider.profile?.cashLimit ? Number(rider.profile.cashLimit) : rules.settings.money.cashLimit;
    if (cashLimit !== null && before.paymentMethod === "CASH") {
      const held = (await cashBalances(tx, restaurantId, riderId)).get(riderId) ?? 0;
      if (held + (await amountDue(tx, before)) > cashLimit) throw new AppError(`${rider.name} would hold more than ${rules.money(cashLimit)} in cash.`, 409, "RIDER_CASH_LIMIT");
    }
  }

  const now = new Date();
  // A rider without a sign-in is told by phone, so there is nothing to wait for.
  const answers = !!rider.profile?.userId;
  const changed = before.job.riderStep !== "NONE" && !!before.riderId;
  await endAssignments(tx, before.id, "REPLACED");
  const respondBy = answers ? new Date(now.getTime() + rules.settings.assignment.acceptSeconds * 1000) : null;
  const assignment = await tx.deliveryAssignment.create({
    data: {
      restaurantId, deliveryId: before.id, riderId, status: answers ? "OFFERED" : "ACCEPTED", mode: options.mode ?? "MANUAL", reason: options.why ?? null,
      respondBy, respondedAt: answers ? null : now, assignedById: actor.id ?? null, assignedBy: actor.name,
    },
  });
  const after = await applyChange(tx, before, {
    kind: "ASSIGNED", actor, riderId, message: `${changed ? "Rider changed to" : "Offered to"} ${rider.name}`, reason: options.why,
    delivery: { riderId }, job: { riderStep: answers ? "OFFERED" : "ACCEPTED", assignedAt: now, acceptedAt: answers ? null : now, arrivedAt: null, autoTriedAt: null },
  });
  await endAlerts(restaurantId, { contextId: `delivery:${before.id}` }, tx);
  if (answers) {
    await raiseAlerts(restaurantId, [{
      key: `delivery-offer:${assignment.id}`, audience: ["DELIVERY"], userId: rider.profile!.userId, severity: "urgent", contextId: `delivery:${before.id}`, href: RIDER_PAGE,
      title: "New delivery for you", message: `Order ${before.order.orderNumber}. Please accept it.`,
    }], tx);
  }
  return after;
}

export async function assignRider(restaurantId: string, deliveryId: string, riderId: string, actor: Actor, options: AssignOptions = {}) {
  const rules = await readRules(restaurantId);
  await adoptRiders(restaurantId);
  return saveAt(async (tx) => assignIn(tx, await lockDelivery(tx, restaurantId, deliveryId), riderId, actor, rules, options));
}

/** Takes the rider off an order that has not been picked up. */
export async function unassign(tx: Tx, before: LockedDelivery, status: "REJECTED" | "EXPIRED" | "REPLACED", actor: Actor, message: string, reason?: string | null) {
  await tx.deliveryAssignment.updateMany({ where: { deliveryId: before.id, status: { in: ["OFFERED", "ACCEPTED"] } }, data: { status, respondedAt: status === "REJECTED" ? new Date() : undefined, endedAt: new Date(), note: reason || null } });
  const after = await applyChange(tx, before, {
    kind: status === "REPLACED" ? "UNASSIGNED" : status, actor, riderId: before.riderId, message, reason,
    delivery: { riderId: null }, job: { riderStep: "NONE", assignedAt: null, acceptedAt: null, arrivedAt: null, stopOrder: 0 },
  });
  await endAlerts(before.restaurantId, { contextId: `delivery:${before.id}` }, tx);
  return after;
}

/** A rider's answer. An offer that ran out or went to someone else can no longer be taken. */
export async function answerOffer(restaurantId: string, deliveryId: string, actor: Actor & { riderId: string }, accept: boolean, reason?: string) {
  const outcome = await saveAt(async (tx) => {
    const before = await lockDelivery(tx, restaurantId, deliveryId);
    const offer = await tx.deliveryAssignment.findFirst({ where: { deliveryId, riderId: actor.riderId }, orderBy: { createdAt: "desc" } });
    if (offer?.status === "ACCEPTED" && accept) return "DONE" as const;
    if (!offer || offer.status !== "OFFERED" || before.riderId !== actor.riderId) return "GONE" as const;
    if (offer.respondBy && offer.respondBy <= new Date()) {
      await unassign(tx, before, "EXPIRED", SYSTEM, `${before.rider?.name ?? "The rider"} did not answer in time`);
      return "LATE" as const;
    }
    if (!accept) {
      await unassign(tx, before, "REJECTED", actor, `${actor.name} declined`, reason);
      return "DONE" as const;
    }
    const now = new Date();
    await tx.deliveryAssignment.update({ where: { id: offer.id }, data: { status: "ACCEPTED", respondedAt: now } });
    await applyChange(tx, before, { kind: "ACCEPTED", actor, message: `${actor.name} accepted`, job: { riderStep: "ACCEPTED", acceptedAt: now } });
    await endAlerts(restaurantId, { contextId: `delivery:${deliveryId}` }, tx);
    return "DONE" as const;
  });
  if (outcome === "LATE") throw new AppError("The time to answer ran out, so this order was offered to someone else.", 409, "OFFER_EXPIRED");
  if (outcome === "GONE") throw new AppError("This order is no longer yours.", 409, "OFFER_GONE");
}

const rank = { PENDING_APPROVAL: 0, APPROVED: 1, PREPARING: 2, READY: 3, SERVED: 4, COMPLETED: 5, CANCELLED: 9 } as const;

/** Finds riders for waiting orders. Safe to run any number of times and from several servers at once. */
export async function autoAssign(restaurantId: string, rules: DeliveryRules) {
  const { mode, startAt } = rules.settings.assignment;
  if (mode !== "AUTO") return 0;
  const waiting = await prisma.delivery.findMany({
    where: { restaurantId, order: { status: { in: ["APPROVED", "PREPARING", "READY"] } }, job: { leg: "WAITING", riderStep: "NONE", closedAt: null } },
    include: { order: { select: { status: true, orderNumber: true } }, job: true }, orderBy: { createdAt: "asc" }, take: 50,
  });
  let given = 0;
  for (const d of waiting) {
    if (rank[d.order.status] < rank[startAt] || isHeld(d.job!)) continue;
    const ranking = await suggestRiders(restaurantId, d.id, { automatic: true, rules });
    if (ranking.best) {
      try {
        await assignRider(restaurantId, d.id, ranking.best.id, SYSTEM, { mode: "AUTO", why: ranking.best.why, seenRiderId: null });
        given += 1;
        continue;
      } catch (error) {
        // Someone else was quicker, which is what the checks are for.
        if (!(error instanceof AppError)) throw error;
        continue;
      }
    }
    if (!d.job!.autoTriedAt) await prisma.deliveryJob.updateMany({ where: { deliveryId: d.id, autoTriedAt: null }, data: { autoTriedAt: new Date() } });
    await raiseAlerts(restaurantId, [{
      key: `delivery-no-rider:${d.id}:${d.job!.redeliveries}`, audience: ["MANAGEMENT", "OWNER"], severity: "urgent", contextId: `delivery:${d.id}`, href: `${ORDERS_PAGE}&open=${d.id}`,
      title: "No rider for a delivery", message: `Order ${d.order.orderNumber}. ${ranking.message}`,
    }]);
  }
  return given;
}

/** Withdraws offers nobody answered. */
export async function expireOffers(restaurantId: string) {
  const late = await prisma.deliveryAssignment.findMany({ where: { restaurantId, status: "OFFERED", respondBy: { lt: new Date() } }, select: { id: true, deliveryId: true }, take: 100 });
  for (const { id, deliveryId } of late) {
    await saveAt(async (tx) => {
      const before = await lockDelivery(tx, restaurantId, deliveryId);
      const offer = await tx.deliveryAssignment.findFirst({ where: { id, status: "OFFERED" } });
      if (!offer) return;
      if (before.riderId !== offer.riderId || before.job.leg !== "WAITING") {
        await tx.deliveryAssignment.update({ where: { id }, data: { status: "EXPIRED", endedAt: new Date() } });
        return;
      }
      await unassign(tx, before, "EXPIRED", SYSTEM, `${before.rider?.name ?? "The rider"} did not answer in time`);
      await raiseAlerts(restaurantId, [{
        key: `delivery-offer-late:${id}`, audience: ["MANAGEMENT", "OWNER"], contextId: `delivery:${deliveryId}`, href: `${ORDERS_PAGE}&open=${deliveryId}`,
        title: "A rider did not answer", message: `Order ${before.order.orderNumber} needs another rider.`,
      }], tx);
    });
  }
  return late.length;
}

/** The rider's own order of stops, or the suggested one. */
export async function setStops(restaurantId: string, riderId: string, ids: string[]) {
  await saveAt(async (tx) => {
    const jobs = await activeJobs(tx, riderId);
    const known = new Set(jobs.map((j) => j.deliveryId));
    const order = [...new Set(ids)].filter((id) => known.has(id));
    if (!order.length) throw new NotFoundError("These deliveries are not active any more.");
    const rest = jobs.map((j) => j.deliveryId).filter((id) => !order.includes(id));
    for (const [index, deliveryId] of [...order, ...rest].entries()) await tx.deliveryJob.update({ where: { deliveryId, restaurantId }, data: { stopOrder: index + 1 } });
    await refreshRider(tx, riderId);
  });
}

export const riderSpot = (location: { lat: number; lng: number; recordedAt: Date } | null | undefined, freshSeconds: number, now = Date.now()) => {
  const point = pointOf(location?.lat, location?.lng);
  return point && location ? { ...point, at: location.recordedAt.toISOString(), fresh: now - location.recordedAt.getTime() < freshSeconds * 1000 } : null;
};
