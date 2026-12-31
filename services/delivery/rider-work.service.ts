import "server-only";
import { z } from "zod";
import { instructionsFor } from "@/lib/cx/attention";
import { nearestOrder, pointOf, roundKm, straightKm } from "@/lib/delivery/geo";
import { RIDER_BUSY, STAGES, type Leg } from "@/lib/delivery/stages";
import { NotFoundError } from "@/lib/errors";
import { sumMoney } from "@/lib/finance/money";
import { describeOptions } from "@/lib/order-options";
import { prisma } from "@/lib/prisma";
import { startOfZonedDay } from "@/lib/timezone";
import { attentionForCustomers } from "@/services/cx/recognition.service";
import { cxReady } from "@/services/cx/ready";
import { readExperience } from "@/services/cx/settings.service";
import { paidSoFar } from "./cash.service";
import { readRules } from "./config.service";
import { riderSpot } from "./dispatch.service";
import { stageFor } from "./job.service";
import { mapConfig } from "./maps.service";
import { payView, riderFigures } from "./riders.service";
import type { RiderSelf } from "./rider-identity.service";
import { openFigures, settlementView } from "./settlement.service";
import { deliverySoon } from "./soon";

/** Steps for the rider about customers who had a problem before. Never why, and never the complaint itself. */
async function careNotes(restaurantId: string, orderIds: string[]) {
  const notes = new Map<string, string[]>();
  if (!orderIds.length || !(await cxReady())) return notes;
  const { complaints } = await readExperience(restaurantId);
  if (!complaints.enabled || !complaints.recognitionEnabled || !complaints.deliveryInstructionsEnabled) return notes;
  const known = await prisma.customerRecognition.findMany({ where: { restaurantId, orderId: { in: orderIds }, confidence: "CONFIRMED", customerId: { not: null } }, select: { orderId: true, customerId: true } });
  const states = await attentionForCustomers(restaurantId, known.map((k) => k.customerId!), complaints);
  for (const k of known) {
    const steps = instructionsFor(states.get(k.customerId!)?.active ?? [], ["DELIVERY"]);
    if (steps.length) notes.set(k.orderId!, steps);
  }
  return notes;
}

/** Everything the rider needs for the work in hand, and nothing about other riders. */
export async function riderHome(rider: RiderSelf) {
  const { restaurantId, id } = rider;
  deliverySoon(restaurantId, { gentle: true });
  const rules = await readRules(restaurantId);
  const today = startOfZonedDay(new Date(), rules.timezone);
  const [profile, venue, shift, rows, done, earned] = await Promise.all([
    prisma.riderProfile.findUniqueOrThrow({ where: { riderId: id }, include: { rider: { include: { location: true } } } }),
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { name: true, phone: true, address: true } }),
    prisma.staffShift.findFirst({ where: { userId: rider.userId, clockOutAt: null }, select: { clockInAt: true } }),
    prisma.delivery.findMany({
      where: { restaurantId, riderId: id, order: { status: { not: "CANCELLED" } }, OR: [{ job: { leg: { in: RIDER_BUSY }, closedAt: null, riderStep: { not: "NONE" } } }, { job: { leg: "DELIVERED", deliveredAt: { gte: today } }, paymentMethod: "CASH", paymentStatus: { not: "SUCCEEDED" } }] },
      include: { job: true, order: { include: { items: { orderBy: { createdAt: "asc" } } } }, assignments: { where: { riderId: id, status: "OFFERED" }, take: 1, select: { respondBy: true } }, proofs: { select: { id: true, kind: true } }, _count: { select: { messages: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.deliveryJob.count({ where: { restaurantId, leg: "DELIVERED", deliveredAt: { gte: today }, delivery: { riderId: id } } }),
    prisma.riderEarning.aggregate({ where: { riderId: id, createdAt: { gte: today }, status: { not: "VOID" }, kind: { in: ["DELIVERY", "TIP", "BONUS"] } }, _sum: { amount: true } }),
  ]);
  const care = await careNotes(restaurantId, rows.map((r) => r.orderId));
  const spot = riderSpot(profile.rider.location, rules.settings.gps.freshSeconds);
  const jobs = await Promise.all(rows.map(async (d) => {
    const job = d.job!;
    const point = pointOf(job.lat, job.lng);
    const offered = job.riderStep === "OFFERED";
    const address = job.address as { area?: string; landmark?: string; instructions?: string };
    const due = Math.max(0, sumMoney([d.order.totalAmount, -(await paidSoFar(prisma, d.orderId))]));
    const stage = stageFor(d.order, job);
    return {
      id: d.id, code: d.deliveryCode, orderNumber: d.order.orderNumber, leg: job.leg as Leg, riderStep: job.riderStep, stage, stageLabel: STAGES[stage], foodReady: d.order.status === "READY" || job.leg !== "WAITING", respondBy: d.assignments[0]?.respondBy?.toISOString() ?? null,
      // Until the rider accepts, the area is enough to decide.
      customerName: offered ? null : d.customerName, customerPhone: offered ? null : d.customerPhone, address: offered ? (address.area || job.zoneName || "Shown after you accept") : d.deliveryAddress,
      landmark: offered ? null : (address.landmark ?? null), instructions: offered ? null : (address.instructions ?? d.notes ?? null), point: offered ? null : point,
      zone: job.zoneName, km: job.distanceKm === null ? null : Number(job.distanceKm), awayKm: spot && point && !offered ? roundKm(straightKm(spot, point) * rules.settings.roadFactor) : null, stop: job.stopOrder,
      items: d.order.items.map((i) => ({ id: i.id, name: i.nameSnapshot, quantity: i.quantity, options: describeOptions(i.selectedVariant, i.selectedModifiers), notes: i.notes })),
      total: Number(d.order.totalAmount), due, payment: d.paymentMethod, collectCash: d.paymentMethod === "CASH" && due > 0, promisedTo: job.promisedTo?.toISOString() ?? null, etaTo: job.etaTo?.toISOString() ?? null, scheduledFor: job.scheduledFor?.toISOString() ?? null,
      care: care.get(d.orderId) ?? [], proofs: d.proofs, messages: d._count.messages,
    };
  }));
  const open = jobs.filter((j) => j.leg !== "DELIVERED");
  const sorted = open.some((j) => j.stop) ? [...open].sort((a, b) => (a.stop || 99) - (b.stop || 99)) : nearestOrder(spot ?? rules.pickup, open);
  return {
    rider: { id, name: rider.name, status: profile.status, sharing: !!profile.sharingSince, maxActive: profile.maxActive ?? rules.settings.assignment.maxActive }, restaurant: { ...venue, pickup: rules.pickup },
    currency: rules.currency, map: mapConfig(), spot, shiftSince: shift?.clockInAt.toISOString() ?? null, jobs: sorted, unpaid: jobs.filter((j) => j.leg === "DELIVERED"), planned: open.some((j) => j.stop),
    today: { delivered: done, earned: Number(earned._sum.amount ?? 0) },
    rules: { code: rules.settings.confirm.code, proof: rules.settings.confirm.proof, gpsSeconds: rules.settings.gps.everySeconds },
  };
}
export type RiderHome = Awaited<ReturnType<typeof riderHome>>;
export type RiderJob = RiderHome["jobs"][number];

const PAGE = 20;
export async function riderHistory(rider: RiderSelf, page: number) {
  const where = { restaurantId: rider.restaurantId, riderId: rider.id, OR: [{ job: { closedAt: { not: null } } }, { order: { status: "CANCELLED" as const } }] };
  const [{ currency }, total, rows] = await Promise.all([
    prisma.restaurant.findUniqueOrThrow({ where: { id: rider.restaurantId }, select: { currency: true } }),
    prisma.delivery.count({ where }),
    prisma.delivery.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { job: true, order: { select: { orderNumber: true, totalAmount: true, status: true } } } }),
  ]);
  const earnings = await prisma.riderEarning.groupBy({ by: ["deliveryId"], where: { riderId: rider.id, deliveryId: { in: rows.map((r) => r.id) }, status: { not: "VOID" } }, _sum: { amount: true } });
  return {
    currency, total, page, pages: Math.max(1, Math.ceil(total / PAGE)),
    // Past customers' names and addresses are no longer the rider's business.
    rows: rows.map((d) => ({ id: d.id, orderNumber: d.order.orderNumber, leg: d.order.status === "CANCELLED" && d.job?.leg === "WAITING" ? "CANCELLED" : (d.job?.leg ?? "DELIVERED"), zone: d.job?.zoneName ?? null, km: d.job?.distanceKm ? Number(d.job.distanceKm) : null, total: Number(d.order.totalAmount), earned: Number(earnings.find((e) => e.deliveryId === d.id)?._sum.amount ?? 0), at: (d.job?.deliveredAt ?? d.job?.closedAt ?? d.updatedAt).toISOString() })),
  };
}

export async function riderMoney(rider: RiderSelf) {
  const { restaurantId, id } = rider;
  const [figures, summary, cash, earnings, settlements, rules, profile] = await Promise.all([
    openFigures(prisma, restaurantId, id), riderFigures(restaurantId, id),
    prisma.riderCash.findMany({ where: { riderId: id }, orderBy: { createdAt: "desc" }, take: 40 }), prisma.riderEarning.findMany({ where: { riderId: id }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.riderSettlement.findMany({ where: { riderId: id }, orderBy: { createdAt: "desc" }, take: 20 }), readRules(restaurantId), prisma.riderProfile.findUniqueOrThrow({ where: { riderId: id } }),
  ]);
  const { since, ...open } = figures;
  return {
    currency: rules.currency, cashHeld: summary.cash, since: since?.toISOString() ?? null, open: { ...open, entryIds: undefined }, paidBy: rules.settings.money.earningsPaidBy, limit: profile.cashLimit === null ? rules.settings.money.cashLimit : Number(profile.cashLimit), pay: payView(profile), summary: summary.summary,
    cash: cash.map((c) => ({ id: c.id, kind: c.kind, amount: Number(c.amount), note: c.note, at: c.createdAt.toISOString() })), earnings: earnings.map((e) => ({ id: e.id, kind: e.kind, amount: Number(e.amount), status: e.status, note: e.note, at: e.createdAt.toISOString() })),
    settlements: settlements.map((s) => settlementView(s)),
  };
}
export type RiderMoney = Awaited<ReturnType<typeof riderMoney>>;

export async function riderProfileView(rider: RiderSelf) {
  const row = await prisma.deliveryRider.findUniqueOrThrow({ where: { id: rider.id }, include: { profile: { include: { user: { select: { email: true, employeeCode: true, joinedAt: true, shifts: { orderBy: { clockInAt: "desc" }, take: 14, select: { id: true, clockInAt: true, clockOutAt: true, totalMinutes: true } } } } } } } });
  const p = row.profile!;
  return {
    name: row.name, phone: row.phone, photoUrl: row.photoUrl, employeeId: p.user?.employeeCode ?? null, vehicle: [p.vehicleColor, p.vehicleModel, row.vehicleType].filter(Boolean).join(" "), plate: row.vehicleReg, employment: p.employment,
    licenceExpiry: p.licenceExpiry?.toISOString().slice(0, 10) ?? null, vehicleExpiry: p.vehicleExpiry?.toISOString().slice(0, 10) ?? null, emergencyName: p.emergencyName, emergencyPhone: p.emergencyPhone, joinedAt: p.user?.joinedAt?.toISOString() ?? null,
    shifts: p.user?.shifts.map((s) => ({ id: s.id, from: s.clockInAt.toISOString(), to: s.clockOutAt?.toISOString() ?? null, minutes: s.totalMinutes })) ?? [],
  };
}
export type RiderProfileView = Awaited<ReturnType<typeof riderProfileView>>;

/** Alerts meant for this rider alone. */
export async function riderNotices(rider: RiderSelf) {
  const rows = await prisma.staffAlert.findMany({ where: { restaurantId: rider.restaurantId, userId: rider.userId }, orderBy: { createdAt: "desc" }, take: 40 });
  return { notices: rows.map((n) => ({ id: n.id, title: n.title, message: n.message, severity: n.severity, at: n.createdAt.toISOString(), ended: !!n.endedAt, read: n.readBy.includes(rider.userId) })) };
}

export const messageInput = z.object({ message: z.string().trim().min(1, "Write a message first.").max(400) });

/** The conversation of one of the rider's own open deliveries. */
export async function riderChat(rider: RiderSelf, deliveryId: string, message?: string) {
  const delivery = await prisma.delivery.findFirst({ where: { id: deliveryId, riderId: rider.id, restaurantId: rider.restaurantId, job: { closedAt: null, riderStep: { in: ["ACCEPTED", "AT_RESTAURANT"] } } }, select: { id: true } });
  if (!delivery) throw new NotFoundError("This chat is closed.");
  if (message) await prisma.deliveryMessage.create({ data: { deliveryId, senderType: "RIDER", senderName: rider.name, message } });
  const rows = await prisma.deliveryMessage.findMany({ where: { deliveryId }, orderBy: { createdAt: "asc" }, take: 100 });
  return { messages: rows.map((m) => ({ id: m.id, senderType: m.senderType, senderName: m.senderName, message: m.message, createdAt: m.createdAt.toISOString() })) };
}
