import "server-only";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { can } from "@/lib/access";
import { instructionsFor, DISPATCH_CHECKLIST } from "@/lib/cx/attention";
import { formatRoute, stopsKm } from "@/lib/delivery/route";
import { nearestOrder, pointOf } from "@/lib/delivery/geo";
import { FAILURE_REASONS, KITCHEN_LABEL, RIDER_BUSY, STAGES, TRAVELLING, type FailureReason, type Leg, type Stage } from "@/lib/delivery/stages";
import { NotFoundError } from "@/lib/errors";
import { sumMoney } from "@/lib/finance/money";
import { PERIODS, resolvePeriod, type Period } from "@/lib/finance/period";
import { describeOptions } from "@/lib/order-options";
import { prisma } from "@/lib/prisma";
import { importDeliveryOrders } from "@/services/delivery.service";
import { attentionForCustomers } from "@/services/cx/recognition.service";
import { cxReady } from "@/services/cx/ready";
import { readExperience } from "@/services/cx/settings.service";
import { cashBalances, paidSoFar } from "./cash.service";
import { readRules } from "./config.service";
import { riderSpot } from "./dispatch.service";
import { adoptOldDeliveries, isHeld, stageFor } from "./job.service";
import type { Viewer } from "./lifecycle.service";
import { mapConfig } from "./maps.service";
import { adoptRiders } from "./rider-identity.service";
import { deliverySoon } from "./soon";

/** Brings older records along and lets waiting work move on. Cheap when there is nothing to do. */
export async function openBoard(restaurantId: string) {
  await importDeliveryOrders(restaurantId);
  await Promise.all([adoptOldDeliveries(restaurantId), adoptRiders(restaurantId)]);
  deliverySoon(restaurantId, { gentle: true });
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const periodQuery = z.object({ period: z.enum(PERIODS).default("today"), from: day.optional(), to: day.optional() });

export async function readPeriod(restaurantId: string, input: z.infer<typeof periodQuery>) {
  const { timezone, currency, name } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true, currency: true, name: true } });
  return { period: resolvePeriod(input.period, timezone, input), timezone, currency, name };
}

const OPEN_ORDER = { in: ["APPROVED", "PREPARING", "READY"] } satisfies Prisma.EnumOrderStatusFilter;

/** The lists people work from. Each one matches a number on the overview. */
export function groupWhere(group: string, now = new Date()): Prisma.DeliveryWhereInput {
  const held: Prisma.DeliveryJobWhereInput = { releaseAt: { gt: now }, releasedAt: null };
  const waiting = (order: Prisma.OrderWhereInput, job: Prisma.DeliveryJobWhereInput = {}): Prisma.DeliveryWhereInput => ({ order, job: { leg: "WAITING", NOT: held, ...job } });
  const groups: Record<string, Prisma.DeliveryWhereInput> = {
    active: { order: { status: { not: "CANCELLED" } }, job: { closedAt: null, leg: { notIn: ["DELIVERED", "CANCELLED"] } } },
    new: { order: { status: "PENDING_APPROVAL" }, createdAt: { gte: new Date(now.getTime() - 30 * 60_000) } },
    approval: { order: { status: "PENDING_APPROVAL" } },
    preparing: waiting({ status: { in: ["APPROVED", "PREPARING"] } }),
    ready: waiting({ status: "READY" }),
    awaiting_rider: waiting({ status: OPEN_ORDER }, { riderStep: "NONE" }),
    assigned: waiting({ status: { not: "CANCELLED" } }, { riderStep: { not: "NONE" } }),
    out: { job: { leg: { in: TRAVELLING } } },
    delivered: { job: { leg: "DELIVERED" } },
    unpaid: { job: { leg: "DELIVERED" }, paymentStatus: { not: "SUCCEEDED" }, order: { status: { not: "CANCELLED" } } },
    failed: { job: { leg: { in: ["FAILED", "RETURNING", "RETURNED"] } } },
    decide: { job: { leg: { in: ["FAILED", "RETURNED"] }, closedAt: null } },
    cancelled: { OR: [{ job: { leg: "CANCELLED" } }, { order: { status: "CANCELLED" }, job: { leg: "WAITING" } }] },
    scheduled: { order: { status: { not: "CANCELLED" } }, job: { leg: "WAITING", ...held } },
    late: { order: { status: OPEN_ORDER }, job: { closedAt: null, promisedTo: { lt: now }, leg: { in: ["WAITING", ...TRAVELLING] } } },
    closed: { job: { closedAt: { not: null } } },
  };
  return groups[group] ?? {};
}

export async function getOverview(restaurantId: string, input: z.infer<typeof periodQuery>) {
  const { period, currency } = await readPeriod(restaurantId, input);
  const within = { gte: period.start, lt: period.end };
  const now = new Date();
  const count = (where: Prisma.DeliveryWhereInput) => prisma.delivery.count({ where: { restaurantId, AND: where } });
  const [live, total, delivered, failed, cancelled, riders, [times], [money], cash, pending] = await Promise.all([
    Promise.all((["new", "approval", "preparing", "ready", "awaiting_rider", "assigned", "out", "scheduled", "late", "decide"] as const).map((g) => count(groupWhere(g, now)))),
    count({ createdAt: within }),
    count({ job: { leg: "DELIVERED", deliveredAt: within } }),
    count({ job: { failedAt: within, leg: { in: ["FAILED", "RETURNING", "RETURNED"] } } }),
    count({ AND: [groupWhere("cancelled"), { OR: [{ job: { closedAt: within } }, { job: { closedAt: null }, updatedAt: within }] }] }),
    prisma.riderProfile.groupBy({ by: ["status"], where: { restaurantId, rider: { isActive: true } }, _count: true }),
    prisma.$queryRaw<{ minutes: number | null; promised: number; ontime: number }[]>`
      SELECT AVG(EXTRACT(EPOCH FROM (j."deliveredAt" - GREATEST(j."createdAt", COALESCE(j."releaseAt", j."createdAt")))) / 60)::float AS minutes,
        COUNT(j."promisedTo")::int AS promised, COUNT(*) FILTER (WHERE j."deliveredAt" <= j."promisedTo")::int AS ontime
      FROM "DeliveryJob" j WHERE j."restaurantId" = ${restaurantId} AND j.leg = 'DELIVERED' AND j."deliveredAt" >= ${period.start} AND j."deliveredAt" < ${period.end}`,
    prisma.$queryRaw<{ food: number; fees: number }[]>`
      SELECT COALESCE(SUM(o."subtotal" - o."discountAmount"), 0)::float AS food, COALESCE(SUM(o."deliveryFee"), 0)::float AS fees
      FROM "DeliveryJob" j JOIN "Delivery" d ON d.id = j."deliveryId" JOIN "Order" o ON o.id = d."orderId"
      WHERE j."restaurantId" = ${restaurantId} AND j.leg = 'DELIVERED' AND o.status <> 'CANCELLED' AND j."deliveredAt" >= ${period.start} AND j."deliveredAt" < ${period.end}`,
    cashBalances(prisma, restaurantId),
    prisma.riderSettlement.count({ where: { restaurantId, status: { in: ["PENDING", "PARTIAL", "DISPUTED"] } } }),
  ]);
  const [fresh, approval, preparing, ready, awaitingRider, assigned, out, scheduled, late, decide] = live;
  const status = (...names: string[]) => riders.filter((r) => names.includes(r.status)).reduce((sum, r) => sum + r._count, 0);
  return {
    currency, period: { key: period.key, from: period.from, to: period.to },
    now: { new: fresh, approval, preparing, ready, awaitingRider, assigned, out, scheduled, late, decide },
    riders: { online: status("ONLINE", "AVAILABLE", "BUSY", "PICKING_UP", "OUT_FOR_DELIVERY", "RETURNING"), available: status("ONLINE", "AVAILABLE"), busy: status("BUSY", "PICKING_UP", "OUT_FOR_DELIVERY", "RETURNING") },
    totals: {
      total, delivered, failed, cancelled, averageMinutes: times.minutes === null ? null : Math.round(times.minutes),
      onTime: times.promised ? Math.round((times.ontime / times.promised) * 1000) / 10 : null, foodSales: money.food, fees: money.fees,
    },
    cash: { outstanding: sumMoney([...cash.values()].filter((v) => v > 0)), riders: [...cash.values()].filter((v) => v > 0).length, settlements: pending },
  };
}
export type DeliveryOverview = Awaited<ReturnType<typeof getOverview>>;

const SORTS = {
  newest: [{ createdAt: "desc" }], oldest: [{ createdAt: "asc" }], due: [{ job: { promisedTo: { sort: "asc", nulls: "last" } } }],
  amount: [{ order: { totalAmount: "desc" } }], customer: [{ customerName: "asc" }],
} satisfies Record<string, Prisma.DeliveryOrderByWithRelationInput[]>;

export const listQuery = z.object({
  group: z.string().max(30).default("active"),
  period: z.enum(["all", ...PERIODS]).default("all"), from: day.optional(), to: day.optional(),
  riderId: z.string().max(64).optional(), zone: z.string().max(80).optional(), payment: z.enum(["CASH", "PREPAID"]).optional(),
  search: z.string().trim().max(100).default(""),
  sort: z.enum(Object.keys(SORTS) as [keyof typeof SORTS, ...(keyof typeof SORTS)[]]).default("newest"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  size: z.coerce.number().int().min(5).max(100).default(20),
});
export type ListQuery = z.infer<typeof listQuery>;

const CARD = {
  job: true,
  order: { select: { id: true, orderNumber: true, status: true, subtotal: true, discountAmount: true, taxAmount: true, totalAmount: true, deliveryFee: true, notes: true, items: { select: { quantity: true, nameSnapshot: true } } } },
  rider: { select: { id: true, name: true, phone: true, vehicleType: true } },
  assignments: { where: { status: "OFFERED" }, select: { respondBy: true }, take: 1 },
} satisfies Prisma.DeliveryInclude;
type CardRow = Prisma.DeliveryGetPayload<{ include: typeof CARD }>;

export function toCard(d: CardRow) {
  const job = d.job!;
  const stage = stageFor(d.order, job, { method: d.paymentMethod, paid: d.paymentStatus === "SUCCEEDED" });
  return {
    id: d.id, code: d.deliveryCode, orderId: d.orderId, orderNumber: d.order.orderNumber, stage, stageLabel: STAGES[stage], kitchen: KITCHEN_LABEL[d.order.status], leg: job.leg as Leg, riderStep: job.riderStep, closed: !!job.closedAt,
    customerName: d.customerName, customerPhone: d.customerPhone, address: d.deliveryAddress, zone: job.zoneName, km: job.distanceKm === null ? null : Number(job.distanceKm), kmEstimated: job.distanceSource === "ESTIMATED",
    items: d.order.items.map((i) => `${i.quantity} × ${i.nameSnapshot}`).join(", "), itemCount: d.order.items.reduce((sum, i) => sum + i.quantity, 0),
    food: sumMoney([d.order.subtotal, -Number(d.order.discountAmount)]), fee: Number(d.order.deliveryFee), total: Number(d.order.totalAmount), payment: d.paymentMethod, paid: d.paymentStatus === "SUCCEEDED",
    rider: d.rider, respondBy: d.assignments[0]?.respondBy?.toISOString() ?? null, createdAt: d.createdAt.toISOString(),
    scheduledFor: job.scheduledFor?.toISOString() ?? null, scheduledTo: job.scheduledTo?.toISOString() ?? null, startsAt: isHeld(job) ? job.releaseAt!.toISOString() : null,
    late: !job.closedAt && !!job.promisedTo && job.promisedTo.getTime() < Date.now(),
    promisedTo: job.promisedTo?.toISOString() ?? null, etaFrom: job.etaFrom?.toISOString() ?? null, etaTo: job.etaTo?.toISOString() ?? null, deliveredAt: job.deliveredAt?.toISOString() ?? null,
    failure: job.failureReason ? (FAILURE_REASONS[job.failureReason as FailureReason] ?? job.failureReason) : null,
  };
}
export type DeliveryCard = ReturnType<typeof toCard>;

async function listWhere(restaurantId: string, input: ListQuery): Promise<Prisma.DeliveryWhereInput> {
  const { search } = input;
  const period = input.period === "all" ? null : (await readPeriod(restaurantId, { ...input, period: input.period })).period;
  const contains = { contains: search, mode: "insensitive" as const };
  return {
    restaurantId,
    AND: [
      groupWhere(input.group),
      period ? { createdAt: { gte: period.start, lt: period.end } } : {},
      input.riderId ? { riderId: input.riderId } : {},
      input.zone ? { job: { zoneName: input.zone } } : {},
      input.payment ? { paymentMethod: input.payment === "CASH" ? "CASH" : { not: "CASH" } } : {},
      search ? { OR: [{ deliveryCode: contains }, { customerName: contains }, { customerPhone: contains }, { deliveryAddress: contains }, { order: { orderNumber: contains } }, { rider: { name: contains } }] } : {},
    ],
  };
}

export async function listDeliveries(restaurantId: string, input: ListQuery) {
  const where = await listWhere(restaurantId, input);
  const [total, rows, zones, { currency }] = await Promise.all([
    prisma.delivery.count({ where }),
    prisma.delivery.findMany({ where, include: CARD, orderBy: [...SORTS[input.sort], { id: "asc" }], skip: (input.page - 1) * input.size, take: input.size }),
    prisma.deliveryJob.findMany({ where: { restaurantId, zoneName: { not: null } }, distinct: ["zoneName"], select: { zoneName: true }, take: 100 }),
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { currency: true } }),
  ]);
  return { total, page: input.page, pages: Math.max(1, Math.ceil(total / input.size)), rows: rows.map(toCard), zones: zones.map((z) => z.zoneName!).sort(), currency };
}
export type DeliveryList = Awaited<ReturnType<typeof listDeliveries>>;

export const EXPORT_LIMIT = 10_000;
export async function exportRows(restaurantId: string, input: ListQuery) {
  const { timezone } = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { timezone: true } });
  const rows = (await prisma.delivery.findMany({ where: await listWhere(restaurantId, input), include: CARD, orderBy: { createdAt: "desc" }, take: EXPORT_LIMIT })).map(toCard);
  const time = (at: string | null) => (at ? new Intl.DateTimeFormat("en-GB", { timeZone: timezone, dateStyle: "short", timeStyle: "short" }).format(new Date(at)) : "");
  return {
    columns: ["Order", "Delivery", "Placed", "Status", "Kitchen", "Customer", "Phone", "Address", "Zone", "Distance km", "Items", "Food", "Delivery fee", "Total", "Payment", "Paid", "Rider", "Promised by", "Delivered", "Failure"],
    rows: rows.map((r) => [r.orderNumber, r.code, time(r.createdAt), r.stageLabel, r.kitchen, r.customerName, r.customerPhone, r.address, r.zone, r.km, r.items, r.food, r.fee, r.total, r.payment, r.paid ? "Yes" : "No", r.rider?.name, time(r.promisedTo), time(r.deliveredAt), r.failure]),
  };
}

/** Practical steps for one order. Complaint texts and history stay with managers. */
async function careFor(restaurantId: string, orderId: string) {
  if (!(await cxReady())) return { steps: [], alert: false };
  const { complaints } = await readExperience(restaurantId);
  if (!complaints.enabled || !complaints.recognitionEnabled || !complaints.deliveryInstructionsEnabled) return { steps: [], alert: false };
  const known = await prisma.customerRecognition.findFirst({ where: { restaurantId, orderId, confidence: "CONFIRMED", customerId: { not: null } }, select: { customerId: true } });
  const attention = known ? (await attentionForCustomers(restaurantId, [known.customerId!], complaints)).get(known.customerId!) : undefined;
  const steps = attention ? instructionsFor(attention.active, ["DELIVERY"]) : [];
  return { steps, alert: steps.length > 0 };
}

/** The buttons that make sense now. The server checks each of them again. */
function actionsFor(viewer: Viewer, d: { order: { status: string }; job: { leg: string; riderStep: string; closedAt: Date | null; scheduledFor: Date | null; packedAt: Date | null }; riderId: string | null }, money: { paid: number; due: number; cash: boolean }) {
  const { order, job } = d;
  const [manage, approve, senior] = [can(viewer, "delivery.manage"), can(viewer, "orders.approve"), can(viewer, "delivery.approve")];
  const waiting = job.leg === "WAITING" && order.status !== "CANCELLED";
  const travelling = TRAVELLING.includes(job.leg as Leg);
  const accepted = ["ACCEPTED", "AT_RESTAURANT"].includes(job.riderStep);
  const back = ["FAILED", "RETURNED"].includes(job.leg) && !job.closedAt;
  const all: [string, boolean][] = [
    ["approve", approve && order.status === "PENDING_APPROVAL"], ["reject", approve && order.status === "PENDING_APPROVAL"],
    ["preparing", manage && waiting && order.status === "APPROVED"], ["ready", manage && waiting && order.status === "PREPARING"],
    ["assign", manage && waiting && order.status !== "PENDING_APPROVAL"], ["unassign", manage && waiting && job.riderStep !== "NONE"],
    ["accept", manage && job.riderStep === "OFFERED" && waiting], ["pack", manage && waiting && order.status === "READY"],
    ["pickup", manage && waiting && accepted && order.status === "READY"], ["depart", manage && job.leg === "PICKED_UP"], ["arriving", manage && job.leg === "ON_THE_WAY"],
    ["deliver", manage && ["ON_THE_WAY", "ARRIVING"].includes(job.leg)], ["collect", manage && job.leg === "DELIVERED" && money.due > 0 && money.cash && !!d.riderId && order.status !== "CANCELLED"],
    ["fail", manage && travelling], ["return", manage && job.leg === "FAILED" && !job.closedAt], ["returned", manage && ["FAILED", "RETURNING"].includes(job.leg) && !job.closedAt],
    ["redeliver", senior && back], ["wastage", senior && back], ["close", senior && back],
    ["delay", manage && !job.closedAt && order.status !== "CANCELLED"], ["reschedule", manage && waiting && !!job.scheduledFor && ["PENDING_APPROVAL", "APPROVED"].includes(order.status)],
    ["payment", manage && money.due > 0 && order.status !== "CANCELLED"], ["note", manage],
    ["cancel", (approve || manage) && waiting && order.status !== "PENDING_APPROVAL"],
    ["refund", can(viewer, "payments.refund") && money.paid > 0 && (job.leg === "DELIVERED" || order.status === "CANCELLED")],
  ];
  return all.filter(([, allowed]) => allowed).map(([name]) => name);
}

export async function getDelivery(viewer: Viewer, id: string) {
  const { restaurantId } = viewer;
  await adoptOldDeliveries(restaurantId, prisma, id);
  const d = await prisma.delivery.findFirst({
    where: { id, restaurantId },
    include: {
      ...CARD, assignments: { orderBy: { createdAt: "desc" }, take: 20, include: { rider: { select: { name: true } } } },
      order: { include: { items: { orderBy: { createdAt: "asc" } }, payments: { orderBy: { createdAt: "asc" } }, customer: { select: { id: true, name: true } } } },
      events: { orderBy: { createdAt: "asc" }, take: 200 }, proofs: { select: { id: true, kind: true, createdAt: true, uploadedBy: true } }, code: { select: { attempts: true, usedAt: true, expiresAt: true, sends: true } },
    },
  });
  if (!d?.job) throw new NotFoundError("Delivery not found.");
  const { job, order } = d;
  const [care, paid, earnings, complaints, rules] = await Promise.all([
    careFor(restaurantId, order.id), paidSoFar(prisma, order.id), prisma.riderEarning.findMany({ where: { deliveryId: id }, select: { kind: true, amount: true, status: true } }),
    can(viewer, "complaints.view") && (await cxReady()) ? prisma.complaint.findMany({ where: { restaurantId, OR: [{ deliveryId: id }, { orderId: order.id }] }, select: { id: true, reference: true, title: true, status: true } }) : [],
    readRules(restaurantId),
  ]);
  const due = order.status === "CANCELLED" ? 0 : Math.max(0, sumMoney([order.totalAmount, -paid]));
  const named = new Map((await prisma.deliveryRider.findMany({ where: { id: { in: d.events.flatMap((e) => e.riderId ?? []) } }, select: { id: true, name: true } })).map((r) => [r.id, r.name]));
  const pricing = job.pricing as { standard?: number; beforeBenefits?: number; free?: string | null; adjusted?: { fee: number; reason: string; by: string } | null };
  const address = job.address as { landmark?: string; instructions?: string };
  return {
    ...toCard({ ...d, assignments: d.assignments.filter((a) => a.status === "OFFERED") }),
    currency: rules.currency, point: pointOf(job.lat, job.lng), landmark: address.landmark ?? null, instructions: address.instructions ?? d.notes ?? order.notes,
    customerId: order.customer?.id ?? null, email: order.guestEmail,
    lines: order.items.map((i) => ({ id: i.id, name: i.nameSnapshot, quantity: i.quantity, unitPrice: Number(i.unitPrice), options: describeOptions(i.selectedVariant, i.selectedModifiers), notes: i.notes })),
    bill: { subtotal: Number(order.subtotal), discount: Number(order.discountAmount), tax: Number(order.taxAmount), service: Number(order.serviceCharge), fee: Number(order.deliveryFee), originalFee: Number(job.originalFee), freeReason: pricing.free ?? null, adjusted: pricing.adjusted ?? null, tip: Number(order.tipAmount), total: Number(order.totalAmount), paid, due },
    payments: order.payments.map((p) => ({ id: p.id, method: p.method, provider: p.provider, status: p.status, total: Number(p.totalPaid), at: p.createdAt.toISOString() })),
    prepMinutes: job.prepMinutes, travelMinutes: job.travelMinutes, promisedFrom: job.promisedFrom?.toISOString() ?? null, delayNote: job.delayNote,
    care, checklist: { items: [...DISPATCH_CHECKLIST, ...care.steps], done: job.packed, by: job.packedBy, at: job.packedAt?.toISOString() ?? null },
    history: d.events.map((e) => ({ id: e.id, at: e.createdAt.toISOString(), from: e.fromStage ? STAGES[e.fromStage as Stage] : null, to: e.toStage ? STAGES[e.toStage as Stage] : null, message: e.message, reason: e.reason, by: e.actorName, rider: (e.riderId && named.get(e.riderId)) || null })),
    offers: d.assignments.map((a) => ({ id: a.id, rider: a.rider.name, status: a.status, why: a.reason, note: a.note, by: a.assignedBy, at: a.createdAt.toISOString() })),
    proofs: d.proofs.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })), confirmation: job.confirmation, recipient: job.recipient, failureNote: job.failureNote, resolution: job.resolution,
    code: d.code && { tries: d.code.attempts, used: !!d.code.usedAt, expired: d.code.expiresAt < new Date() }, needsCode: rules.settings.confirm.code, earnings: earnings.map((e) => ({ ...e, amount: Number(e.amount) })), complaints,
    actions: actionsFor(viewer, { ...d, job }, { paid, due, cash: d.paymentMethod === "CASH" }),
  };
}
export type DeliveryDetails = Awaited<ReturnType<typeof getDelivery>>;

/** Everything on the dispatcher's map. Positions that are too old are marked, never drawn as live. */
export async function getLiveMap(restaurantId: string) {
  const rules = await readRules(restaurantId);
  const { freshSeconds } = rules.settings.gps;
  const [rows, riders] = await Promise.all([
    prisma.delivery.findMany({ where: { restaurantId, ...groupWhere("active") }, include: CARD, orderBy: { createdAt: "asc" }, take: 300 }),
    prisma.deliveryRider.findMany({ where: { restaurantId, isActive: true }, include: { profile: { select: { status: true, sharingSince: true } }, location: true }, orderBy: { name: "asc" } }),
  ]);
  const cards = rows.map((d) => ({ ...toCard(d), point: pointOf(d.job!.lat, d.job!.lng), stop: d.job!.stopOrder }));
  const trails = await prisma.deliveryTrackPoint.findMany({ where: { deliveryId: { in: cards.filter((c) => TRAVELLING.includes(c.leg)).map((c) => c.id) } }, orderBy: { at: "asc" }, take: 3_000, select: { deliveryId: true, lat: true, lng: true } });
  return {
    map: mapConfig(), pickup: rules.pickup, currency: rules.currency, freshSeconds, zones: rules.zones.filter((z) => z.isActive).map(({ id, name, kind, color, center, radiusKm, polygon }) => ({ id, name, kind, color, center: center ?? rules.pickup, radiusKm, polygon })),
    deliveries: cards.map((c) => ({ ...c, trail: trails.filter((t) => t.deliveryId === c.id).map((t): [number, number] => [t.lat, t.lng]) })),
    riders: riders.map((r) => {
      const spot = riderSpot(r.location, freshSeconds);
      const mine = cards.filter((c) => c.rider?.id === r.id && RIDER_BUSY.includes(c.leg) && c.riderStep !== "NONE");
      const ordered = mine.some((c) => c.stop) ? mine.sort((a, b) => (a.stop || 99) - (b.stop || 99)) : nearestOrder(spot ?? rules.pickup, mine);
      return {
        id: r.id, name: r.name, phone: r.phone, vehicle: r.vehicleType, status: r.profile?.status ?? "OFFLINE", sharing: !!r.profile?.sharingSince, spot: spot && { ...spot, accuracy: r.location!.accuracy, demo: r.location!.source === "DEMO" },
        stops: ordered.map((c) => c.id), routeKm: stopsKm(spot ?? rules.pickup, ordered, rules.settings.roadFactor), route: formatRoute(spot ?? rules.pickup, ordered),
      };
    }),
  };
}
export type LiveMapData = Awaited<ReturnType<typeof getLiveMap>>;
export type { Period };
