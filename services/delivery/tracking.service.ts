import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { nearestOrder, pointOf } from "@/lib/delivery/geo";
import { STAGES, TRAVELLING, type Leg, type RiderStep } from "@/lib/delivery/stages";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { sumMoney } from "@/lib/finance/money";
import { isOnlinePaymentConfigured } from "@/lib/payments";
import { prisma } from "@/lib/prisma";
import { isOpenComplaint } from "@/lib/cx/complaints";
import { categoriesOf, openComplaint } from "@/services/cx/complaint.service";
import { forGuest } from "@/services/cx/guest-complaint.service";
import { readGuestIdentity } from "@/services/cx/identity.service";
import { cxReady } from "@/services/cx/ready";
import { queueScreening, reviewEdited, screenReviewSafely } from "@/services/cx/review-complaint.service";
import type { CookieReader } from "@/services/guest.service";
import { paidSoFar } from "./cash.service";
import { readRules } from "./config.service";
import { codeForCustomer, renewCode } from "./confirm.service";
import { riderSpot } from "./dispatch.service";
import { activeJobs, adoptOldDeliveries, stageFor } from "./job.service";
import { mapConfig } from "./maps.service";
import { deliverySoon } from "./soon";

/** The long random order id is the key to this page. Order numbers are easy to guess, so they open nothing. */
async function findTracked(key: string) {
  const include = {
    job: true, code: true, rider: { include: { location: true, profile: { select: { vehicleModel: true, vehicleColor: true, whatsapp: true } } } },
    restaurant: { select: { id: true, name: true, slug: true, phone: true, address: true, logoUrl: true, currency: true, timezone: true } },
    order: { include: { items: { select: { id: true, nameSnapshot: true, quantity: true, unitPrice: true, startedAt: true } }, reviews: { select: { rating: true, comment: true }, take: 1 } } },
    events: { where: { kind: { in: ["PREPARING", "READY"] } }, orderBy: { createdAt: "asc" }, select: { kind: true, createdAt: true } },
  } satisfies Prisma.DeliveryInclude;
  const read = () => prisma.delivery.findFirst({ where: { OR: [{ orderId: key }, { id: key }] }, include });
  let found = await read();
  if (found && !found.job) {
    await adoptOldDeliveries(found.restaurantId, prisma, found.id);
    found = await read();
  }
  if (!found?.job) throw new NotFoundError("Delivery order not found.");
  return { ...found, job: found.job };
}

/** Another customer's address must not be readable from the rider's route, so the position shows only on the way here. */
async function isNextStop(riderId: string, deliveryId: string, from: { lat: number; lng: number } | null) {
  const stops = (await activeJobs(prisma, riderId)).filter((j) => TRAVELLING.includes(j.leg as Leg)).map((j) => ({ id: j.deliveryId, stop: j.stopOrder, point: pointOf(j.lat, j.lng) }));
  if (stops.length <= 1) return true;
  const planned = stops.filter((s) => s.stop).sort((a, b) => a.stop - b.stop);
  return (planned.length ? planned : nearestOrder(from, stops))[0]?.id === deliveryId;
}

const KEEP_CONTACT_MS = 2 * 3_600_000;

export async function getTracking(key: string) {
  const d = await findTracked(key);
  const { job, order, rider } = d;
  const rules = await readRules(d.restaurantId);
  const { settings } = rules;
  const cancelled = order.status === "CANCELLED";
  const over = cancelled || !!job.closedAt || job.leg === "DELIVERED";
  const leg = job.leg as Leg;
  const step = job.riderStep as RiderStep;
  const paid = await paidSoFar(prisma, order.id);
  const endedAt = job.trackingEndsAt ?? job.closedAt;
  // Contact details disappear soon after the end, in case the link was shared.
  const recent = !over || !endedAt || Date.now() - endedAt.getTime() < KEEP_CONTACT_MS;

  const withRider = !over && !!rider && ["ACCEPTED", "AT_RESTAURANT"].includes(step) && leg !== "RETURNED";
  const moving = withRider && (leg === "ON_THE_WAY" || leg === "ARRIVING");
  const spot = moving && settings.gps.customerSees ? riderSpot(rider.location, settings.gps.freshSeconds) : null;
  const next = moving ? await isNextStop(rider.id, d.id, spot) : true;
  const stage = stageFor(order, job, { method: d.paymentMethod, paid: d.paymentStatus === "SUCCEEDED" });
  const time = (at: Date | null | undefined) => at?.toISOString() ?? null;
  const eventAt = (kind: string) => time(d.events.find((e) => e.kind === kind)?.createdAt);
  const started = ["PREPARING", "READY", "SERVED", "COMPLETED"].includes(order.status);
  const steps = [
    { key: "RECEIVED", at: time(d.createdAt), done: true },
    { key: "CONFIRMED", at: time(order.approvedAt), done: order.status !== "PENDING_APPROVAL" && !(cancelled && !order.approvedAt) },
    { key: "PREPARING", at: eventAt("PREPARING"), done: started },
    { key: "READY", at: time(order.readyAt) ?? eventAt("READY"), done: started && order.status !== "PREPARING" },
    { key: "RIDER", at: time(job.acceptedAt), done: ["ACCEPTED", "AT_RESTAURANT"].includes(step) || (leg !== "WAITING" && leg !== "CANCELLED") },
    { key: "PICKED_UP", at: time(job.pickedUpAt), done: !!job.pickedUpAt },
    { key: "ON_THE_WAY", at: time(job.departedAt), done: !!job.departedAt },
    { key: "DELIVERED", at: time(job.deliveredAt), done: leg === "DELIVERED" },
  ] as const;
  const address = job.address as { area?: string; city?: string };
  const cx = await cxReady();
  const complaints = cx
    ? await prisma.complaint.findMany({ where: { deliveryId: d.id, source: "DELIVERY", createdById: null }, orderBy: { createdAt: "desc" }, take: 5, include: { recoveries: { where: { status: { in: ["APPROVED", "COMPLETED"] } }, select: { type: true } } } })
    : [];
  return {
    restaurant: { name: d.restaurant.name, slug: d.restaurant.slug, phone: d.restaurant.phone, address: d.restaurant.address, logoUrl: d.restaurant.logoUrl, currency: d.restaurant.currency, timezone: d.restaurant.timezone },
    id: d.id, orderId: order.id, orderNumber: order.orderNumber, stage, stageLabel: STAGES[stage], over, delivered: leg === "DELIVERED", cancelled, failed: ["FAILED", "RETURNING", "RETURNED"].includes(leg), steps,
    placedAt: d.createdAt.toISOString(), deliveredAt: time(job.deliveredAt), scheduled: job.scheduledFor && { from: job.scheduledFor.toISOString(), to: time(job.scheduledTo) },
    eta: over || !job.etaFrom || !job.etaTo ? null : { from: job.etaFrom.toISOString(), to: job.etaTo.toISOString(), late: job.etaTo < new Date() }, delayNote: over ? null : job.delayNote,
    customerName: recent ? d.customerName : null, address: recent ? d.deliveryAddress : [address.area, address.city].filter(Boolean).join(", ") || null,
    rider: withRider ? { name: rider.name, vehicle: [rider.profile?.vehicleColor, rider.profile?.vehicleModel ?? rider.vehicleType].filter(Boolean).join(" "), plate: rider.vehicleReg, phone: settings.customer.riderContact ? rider.phone : null } : null,
    map: over ? null : { ...mapConfig(), pickup: rules.pickup, home: pointOf(job.lat, job.lng) },
    position: spot && next ? { lat: spot.lat, lng: spot.lng, at: spot.at, fresh: spot.fresh, demo: rider?.location?.source === "DEMO" } : null,
    /** The rider brings another order first; where is not said. */
    otherStopFirst: moving && !next,
    code: settings.confirm.code && TRAVELLING.includes(leg) && !cancelled ? codeForCustomer(d.id, d.code) : null,
    items: order.items.map((i) => ({ id: i.id, name: i.nameSnapshot, quantity: i.quantity, unitPrice: Number(i.unitPrice) })),
    bill: { subtotal: Number(order.subtotal), discount: Number(order.discountAmount), tax: Number(order.taxAmount), service: Number(order.serviceCharge), fee: Number(order.deliveryFee), originalFee: Number(job.originalFee), tip: Number(order.tipAmount), total: Number(order.totalAmount), paid, due: cancelled ? 0 : Math.max(0, sumMoney([order.totalAmount, -paid])) },
    payment: d.paymentMethod, canPayOnline: !over && d.paymentMethod === "CARD" && paid === 0 && isOnlinePaymentConfigured(),
    chat: withRider, report: cx ? { categories: (await categoriesOf(d.restaurantId)).filter((g) => ["Delivery", "Order Issues", "Food Quality", "Payment & Billing"].includes(g.group)), sent: complaints.map(forGuest) } : null,
    feedback: leg === "DELIVERED" && settings.customer.feedback ? { rating: order.reviews[0]?.rating ?? null } : null,
    updatedAt: new Date(Math.max(d.updatedAt.getTime(), job.updatedAt.getTime(), order.updatedAt.getTime())).toISOString(),
  };
}
export type Tracking = Awaited<ReturnType<typeof getTracking>>;

const requestId = z.string().trim().min(8).max(64);
export const trackingActionInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("newCode") }),
  z.object({ action: z.literal("report"), category: z.string().min(1).max(80), description: z.string().trim().min(5, "Please tell us what happened.").max(2000), requestId }),
  z.object({ action: z.literal("feedback"), rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).default(""), requestId }),
]);

const keyed = (prefix: string, deliveryId: string, request: string) => `${prefix}-${createHash("sha256").update(`${deliveryId}:${request}`).digest("hex").slice(0, 24)}`;

export async function trackingAction(key: string, input: z.infer<typeof trackingActionInput>, readCookie: CookieReader) {
  const d = await findTracked(key);
  const rules = await readRules(d.restaurantId);
  if (input.action === "newCode") {
    if (!rules.settings.confirm.code || !TRAVELLING.includes(d.job.leg as Leg)) throw new ConflictError("There is no code to renew now.");
    return renewCode(d.id, rules.settings);
  }
  if (!(await cxReady())) throw new AppError("This is not available yet. Please call the restaurant.", 503, "CX_SETUP_NEEDED");
  const verified = await readGuestIdentity(d.restaurantId, readCookie);
  if (input.action === "report") {
    const id = keyed("delivery", d.id, input.requestId);
    const earlier = await prisma.complaint.findUnique({ where: { id }, select: { reference: true } });
    if (earlier) return { reference: earlier.reference };
    const open = await prisma.complaint.findMany({ where: { deliveryId: d.id, source: "DELIVERY" }, select: { status: true } });
    if (open.filter((c) => isOpenComplaint(c.status)).length >= 3) throw new AppError("We already have your reports for this order and are working on them.", 429, "REPORT_LIMIT");
    try {
      const { reference } = await openComplaint(d.restaurantId, {
        id, title: `${input.category}: ${d.order.orderNumber}`.slice(0, 140), category: input.category, description: input.description, source: "DELIVERY", orderId: d.orderId, deliveryId: d.id,
        customerId: verified?.customerId ?? null, identityVerified: !!verified?.customerId, contactName: d.customerName, contactPhone: d.customerPhone, contactEmail: d.order.guestEmail,
      }, { id: null, name: "Customer" });
      return { reference };
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      return { reference: (await prisma.complaint.findUniqueOrThrow({ where: { id }, select: { reference: true } })).reference };
    }
  }
  if (d.job.leg !== "DELIVERED" || !rules.settings.customer.feedback) throw new ConflictError("Feedback opens after the delivery.");
  const review = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`review:${d.orderId}`}))`;
    const earlier = await tx.review.findFirst({ where: { orderId: d.orderId } });
    const data = { rating: input.rating, comment: input.comment || null };
    if (earlier) {
      const changed = await tx.review.update({ where: { id: earlier.id }, data });
      await reviewEdited(tx, changed);
      return changed;
    }
    const created = await tx.review.create({ data: { ...data, id: keyed("rev", d.id, input.requestId), restaurantId: d.restaurantId, orderId: d.orderId, customerId: verified?.customerId ?? null } });
    await queueScreening(tx, created, { guestKey: d.order.guestKey ?? d.id, sessionId: null, guestName: d.customerName });
    return created;
  }, { timeout: 15_000, maxWait: 10_000 });
  after(() => screenReviewSafely(review.id));
  return { rating: review.rating };
}

export async function trackedId(key: string) {
  const d = await prisma.delivery.findFirst({ where: { OR: [{ orderId: key }, { id: key }] }, select: { id: true, restaurantId: true, customerName: true, riderId: true, job: { select: { leg: true, closedAt: true } } } });
  if (!d) throw new NotFoundError("Delivery order not found.");
  deliverySoon(d.restaurantId, { gentle: true });
  return d;
}
