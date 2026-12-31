import "server-only";
import { Prisma, type Delivery, type DeliveryJob, type OrderStatus } from "@prisma/client";
import { nearestOrder, pointOf, straightKm, type Point } from "@/lib/delivery/geo";
import type { Quote } from "@/lib/delivery/pricing";
import { legacyStatus, legOfLegacy, RIDER_BUSY, stageOf, STAGES, workingStatus, type Leg, type RiderStep, type Stage } from "@/lib/delivery/stages";
import { etaWindow, minutesLeft, travelMinutes } from "@/lib/delivery/timing";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { DeliveryRules } from "./config.service";
import type { Trip } from "./maps.service";
import type { Schedule } from "./quote.service";

export type Tx = Prisma.TransactionClient;
export const TX = { timeout: 20_000, maxWait: 10_000 };

export interface Actor { id?: string | null; name: string; riderId?: string | null }
export const SYSTEM: Actor = { name: "Automatic" };
export const CUSTOMER: Actor = { name: "Customer" };

type JobState = Pick<DeliveryJob, "riderStep" | "leg" | "releaseAt" | "releasedAt" | "autoTriedAt">;
interface OrderFacts { status: OrderStatus }

export const isHeld = (job: Pick<DeliveryJob, "releaseAt" | "releasedAt">, now = new Date()) => !!job.releaseAt && !job.releasedAt && job.releaseAt > now;

export const stageFor = (order: OrderFacts, job: JobState, payment?: { method: string; paid: boolean }): Stage =>
  stageOf({
    order: order.status, riderStep: job.riderStep as RiderStep, leg: job.leg as Leg, held: isHeld(job), searching: !!job.autoTriedAt,
    awaitingPayment: payment?.method === "CARD" && !payment.paid,
  });

export interface Address { houseNumber?: string; street?: string; area?: string; city?: string; landmark?: string; instructions?: string }

export interface NewJob {
  point: Point | null;
  address: Address;
  quote: Quote;
  trip: Trip | null;
  rules: DeliveryRules;
  schedule: Schedule | null;
  /** What staff changed the fee to, and why. */
  adjusted?: { fee: number; reason: string; by: string } | null;
  charged: number;
  prepMinutes?: number;
}

/** The delivery details that go with a new order. Runs in the order's own transaction. */
export async function openJob(tx: Tx, delivery: Pick<Delivery, "id" | "restaurantId" | "riderId">, input: NewJob, actor: Actor) {
  const { quote, trip, rules, schedule } = input;
  const now = new Date();
  const prep = input.prepMinutes ?? rules.settings.prepMinutes;
  const travel = trip?.minutes ?? travelMinutes(null, rules.settings.speedKmh, Math.max(5, rules.fallbackMinutes - prep));
  const promised = schedule ?? (quote.minutes
    ? { from: new Date(now.getTime() + quote.minutes.min * 60_000), to: new Date(now.getTime() + quote.minutes.max * 60_000) }
    : etaWindow(now, minutesLeft({ now, stage: "CONFIRMED", prepMinutes: prep, startedAt: null, kitchenQueue: await kitchenQueue(tx, delivery.restaurantId), travelMinutes: travel, toPickupMinutes: null, remainingMinutes: null, stopsBefore: 0 }, false)!));
  await tx.deliveryJob.create({
    data: {
      restaurantId: delivery.restaurantId, deliveryId: delivery.id, lat: input.point?.lat, lng: input.point?.lng, address: { ...input.address },
      zoneId: quote.zone?.id, zoneName: quote.zone?.name, distanceKm: quote.distanceKm, distanceSource: quote.distanceSource,
      originalFee: input.adjusted?.fee ?? quote.originalFee,
      pricing: { standard: quote.originalFee, beforeBenefits: input.adjusted?.fee ?? quote.fee, charged: input.charged, free: quote.freeReason, adjusted: input.adjusted ? { ...input.adjusted } : null },
      prepMinutes: prep, travelMinutes: travel, promisedFrom: promised.from, promisedTo: promised.to, etaFrom: promised.from, etaTo: promised.to,
      ...(schedule ? { scheduledFor: schedule.from, scheduledTo: schedule.to, releaseAt: schedule.kitchenAt } : {}),
    },
  });
  await tx.delivery.update({ where: { id: delivery.id }, data: { estimatedDeliveryAt: promised.to, estimatedMinutes: Math.max(1, Math.round((promised.to.getTime() - now.getTime()) / 60_000)) } });
  await note(tx, delivery, { kind: "CREATED", to: schedule ? "SCHEDULED" : "RECEIVED", message: "Order received", actor });
}

const kitchenQueue = (db: Tx, restaurantId: string, except?: string) =>
  db.order.count({ where: { restaurantId, status: { in: ["APPROVED", "PREPARING"] }, NOT: { id: except ?? "" }, createdAt: { gte: new Date(Date.now() - 6 * 3_600_000) } } });

interface Note { kind: string; from?: Stage | null; to?: Stage | null; message: string; reason?: string | null; actor: Actor; riderId?: string | null; data?: object }

export const note = (tx: Tx, delivery: { id: string; restaurantId: string }, n: Note) =>
  tx.deliveryEvent.create({
    data: {
      restaurantId: delivery.restaurantId, deliveryId: delivery.id, kind: n.kind, fromStage: n.from, toStage: n.to, message: n.message, reason: n.reason || null,
      actorId: n.actor.id ?? null, actorName: n.actor.name, riderId: n.riderId ?? n.actor.riderId ?? null, data: (n.data as Prisma.InputJsonValue) ?? undefined,
    },
  });

const LOCKED = { order: true, job: true, rider: { select: { id: true, name: true } } } satisfies Prisma.DeliveryInclude;
export type LockedDelivery = Prisma.DeliveryGetPayload<{ include: typeof LOCKED }> & { job: DeliveryJob };

/** Reads a delivery so that nobody else can change it until this transaction ends. */
export async function lockDelivery(tx: Tx, restaurantId: string, deliveryId: string): Promise<LockedDelivery> {
  // The order is locked first everywhere, so kitchen and delivery updates cannot block each other.
  await tx.$queryRaw`SELECT o."id" FROM "Order" o JOIN "Delivery" d ON d."orderId" = o."id" WHERE d."id" = ${deliveryId} AND d."restaurantId" = ${restaurantId} FOR UPDATE OF o`;
  await tx.$queryRaw`SELECT "id" FROM "Delivery" WHERE "id" = ${deliveryId} AND "restaurantId" = ${restaurantId} FOR UPDATE`;
  const found = await tx.delivery.findFirst({ where: { id: deliveryId, restaurantId }, include: LOCKED });
  if (!found) throw new NotFoundError("Delivery not found.");
  if (!found.job) {
    await adoptOldDeliveries(restaurantId, tx, deliveryId);
    return (await tx.delivery.findUniqueOrThrow({ where: { id: deliveryId }, include: LOCKED })) as LockedDelivery;
  }
  return found as LockedDelivery;
}

export const lockedStage = (d: LockedDelivery) => stageFor(d.order, d.job);

export interface Change {
  job?: Prisma.DeliveryJobUncheckedUpdateInput;
  delivery?: Prisma.DeliveryUncheckedUpdateInput;
  kind: string;
  message: string;
  reason?: string | null;
  actor: Actor;
  riderId?: string | null;
  data?: object;
}

/** Applies one change, keeps the older status in step and writes both histories. */
export async function applyChange(tx: Tx, before: LockedDelivery, change: Change): Promise<LockedDelivery> {
  const from = lockedStage(before);
  const job = change.job ? await tx.deliveryJob.update({ where: { deliveryId: before.id }, data: change.job }) : before.job;
  const order = await tx.order.findUniqueOrThrow({ where: { id: before.orderId } });
  const status = legacyStatus({ order: order.status, riderStep: job.riderStep as RiderStep, leg: job.leg as Leg });
  const delivery = await tx.delivery.update({ where: { id: before.id }, data: { ...change.delivery, status }, include: LOCKED });
  const after = { ...delivery, order, job } as LockedDelivery;
  await note(tx, before, { kind: change.kind, from, to: lockedStage(after), message: change.message, reason: change.reason, actor: change.actor, riderId: change.riderId ?? after.riderId, data: change.data });
  if (status !== before.status) {
    await tx.deliveryStatusHistory.create({ data: { deliveryId: before.id, status, note: [change.message, change.reason].filter(Boolean).join(": "), changedBy: change.actor.id ?? null } });
  }
  for (const riderId of [...new Set([before.riderId, after.riderId])].sort()) if (riderId) await refreshRider(tx, riderId);
  return after;
}

/** Works out a rider's status from the deliveries they hold. */
export async function refreshRider(tx: Tx, riderId: string) {
  const [profile, jobs] = await Promise.all([
    tx.riderProfile.findUnique({ where: { riderId }, include: { rider: { select: { isActive: true } } } }),
    activeJobs(tx, riderId),
  ]);
  if (!profile) return;
  const settings = await tx.deliveryConfig.findUnique({ where: { restaurantId: profile.restaurantId }, select: { settings: true } });
  const limit = profile.maxActive ?? (settings?.settings as { assignment?: { maxActive?: number } } | null)?.assignment?.maxActive ?? 3;
  const status = workingStatus(profile.status, jobs.map((j) => ({ leg: j.leg as Leg, riderStep: j.riderStep as RiderStep })), limit);
  if (status !== profile.status) await tx.riderProfile.update({ where: { riderId }, data: { status, statusSince: new Date() } });
  const availability = status === "AVAILABLE" || status === "ONLINE" ? "AVAILABLE" : ["OFFLINE", "ON_BREAK", "UNAVAILABLE"].includes(status) ? "OFFLINE" : "BUSY";
  await tx.deliveryRider.updateMany({ where: { id: riderId, NOT: { availability } }, data: { availability } });
}

export const activeJobs = (db: Tx, riderId: string) =>
  db.deliveryJob.findMany({
    where: { leg: { in: RIDER_BUSY }, closedAt: null, riderStep: { not: "NONE" }, delivery: { riderId, order: { status: { not: "CANCELLED" } } } },
    include: { delivery: { select: { id: true, orderId: true, order: { select: { status: true } } } } }, orderBy: [{ stopOrder: "asc" }, { createdAt: "asc" }],
  });

/** Gives deliveries and riders from before this update the records the new screens read. Adds rows only. */
export async function adoptOldDeliveries(restaurantId: string, db: Tx = prisma, onlyId?: string) {
  const old = await db.delivery.findMany({ where: { restaurantId, job: null, ...(onlyId ? { id: onlyId } : {}) }, take: 2_000, orderBy: { createdAt: "desc" } });
  if (old.length) {
    await db.deliveryJob.createMany({
      skipDuplicates: true,
      data: old.map((d) => {
        const { leg, riderStep } = legOfLegacy(d.status);
        const over = leg !== "WAITING" && RIDER_BUSY.includes(leg) === false || leg === "FAILED";
        return {
          restaurantId, deliveryId: d.id, leg, riderStep: d.riderId ? riderStep : "NONE", originalFee: d.deliveryFee, pricing: { charged: Number(d.deliveryFee), imported: true },
          promisedTo: d.estimatedDeliveryAt, etaTo: d.estimatedDeliveryAt, createdAt: d.createdAt,
          deliveredAt: leg === "DELIVERED" ? (d.actualDeliveryAt ?? d.updatedAt) : null, failedAt: leg === "FAILED" ? d.updatedAt : null, closedAt: over ? d.updatedAt : null,
        };
      }),
    });
  }
  return old.length;
}

export async function saveAt<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(work, TX);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") throw new ConflictError("Someone else changed this delivery. Refresh and try again.");
    throw error;
  }
}

/** A new arrival range from what is known right now. Saved only when it really moved. */
export async function refreshEta(deliveryId: string, rules: DeliveryRules, now = new Date()) {
  const d = await prisma.delivery.findUnique({ where: { id: deliveryId }, include: { order: { include: { items: { select: { startedAt: true } } } }, job: true, rider: { include: { location: true } } } });
  if (!d?.job) return null;
  const stage = stageFor(d.order, d.job);
  const target = pointOf(d.job.lat, d.job.lng);
  const spot = d.rider?.location;
  const fresh = spot && now.getTime() - spot.recordedAt.getTime() < rules.settings.gps.freshSeconds * 1000 ? { lat: spot.lat, lng: spot.lng } : null;
  const minutesTo = (from: Point, to: Point) => travelMinutes(straightKm(from, to) * rules.settings.roadFactor, rules.settings.speedKmh, 0);
  const others = d.riderId ? (await activeJobs(prisma, d.riderId)).filter((j) => j.deliveryId !== d.id && ["ON_THE_WAY", "ARRIVING", "PICKED_UP"].includes(j.leg)) : [];
  const position = nearestOrder(fresh, [...others, d.job].map((j) => ({ id: j.deliveryId, point: pointOf(j.lat, j.lng) }))).findIndex((s) => s.id === d.id);
  const planned = others.filter((j) => (j.stopOrder || 0) < (d.job!.stopOrder || 0)).length;
  const left = minutesLeft({
    now, stage, prepMinutes: d.job.prepMinutes, kitchenQueue: await kitchenQueue(prisma, d.restaurantId, d.orderId), travelMinutes: d.job.travelMinutes,
    startedAt: d.order.items.map((i) => i.startedAt).filter((t): t is Date => !!t).sort((a, b) => a.getTime() - b.getTime())[0] ?? null,
    toPickupMinutes: fresh && rules.pickup ? minutesTo(fresh, rules.pickup) : null, remainingMinutes: fresh && target ? minutesTo(fresh, target) : null,
    stopsBefore: d.job.stopOrder ? planned : Math.max(0, position),
  }, ["READY", "SERVED", "COMPLETED"].includes(d.order.status));
  if (left === null) return null;
  const window = etaWindow(now, left);
  const moved = !d.job.etaTo || Math.abs(d.job.etaTo.getTime() - window.to.getTime()) >= 5 * 60_000 || d.job.etaTo < now;
  if (!moved) return { from: d.job.etaFrom ?? window.from, to: d.job.etaTo! };
  await prisma.deliveryJob.updateMany({ where: { deliveryId, closedAt: null }, data: { etaFrom: window.from, etaTo: window.to } });
  return window;
}

export const stageLabel = (stage: Stage) => STAGES[stage];
