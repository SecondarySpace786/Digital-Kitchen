import "server-only";
import type { z } from "zod";
import { analyseDeliveries, type DeliveryFact } from "@/lib/delivery/stats";
import type { Leg } from "@/lib/delivery/stages";
import { addDays, localDay } from "@/lib/finance/period";
import { sumMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { getZonedParts } from "@/lib/timezone";
import { cxReady } from "@/services/cx/ready";
import { readPeriod, type periodQuery } from "./board.service";

const MOST = 20_000;

/** One row per delivery with everything the reports count. */
export async function deliveryFacts(restaurantId: string, range: { start: Date; end: Date }, riderId?: string): Promise<DeliveryFact[]> {
  const rows = await prisma.delivery.findMany({
    where: { restaurantId, createdAt: { gte: range.start, lt: range.end }, job: { isNot: null }, ...(riderId ? { riderId } : {}) },
    select: {
      id: true, orderId: true, createdAt: true, riderId: true, rider: { select: { name: true } }, job: true,
      order: { select: { status: true, subtotal: true, discountAmount: true, deliveryFee: true, approvedAt: true, readyAt: true, reviews: { select: { rating: true }, take: 1 } } },
    },
    orderBy: { createdAt: "desc" }, take: MOST,
  });
  const ids = rows.map((r) => r.id);
  const [pay, complaints] = await Promise.all([
    prisma.riderEarning.groupBy({ by: ["deliveryId"], where: { restaurantId, deliveryId: { in: ids }, kind: { not: "TIP" }, status: { not: "VOID" } }, _sum: { amount: true } }),
    (async () => ((await cxReady()) ? prisma.complaint.groupBy({ by: ["deliveryId"], where: { restaurantId, deliveryId: { in: ids } }, _count: true }) : []))(),
  ]);
  const payOf = new Map(pay.map((p) => [p.deliveryId, Number(p._sum.amount ?? 0)]));
  const complaintsOf = new Map(complaints.map((c) => [c.deliveryId, c._count]));
  return rows.map(({ job, order, ...d }) => ({
    createdAt: d.createdAt, leg: job!.leg as Leg, orderCancelled: order.status === "CANCELLED", zone: job!.zoneName, riderId: d.riderId, rider: d.rider?.name ?? null,
    km: job!.distanceKm === null ? null : Number(job!.distanceKm), food: sumMoney([order.subtotal, -Number(order.discountAmount)]), fee: Number(order.deliveryFee), originalFee: Number(job!.originalFee),
    riderPay: payOf.get(d.id) ?? 0, startAt: job!.releaseAt && job!.releaseAt > d.createdAt ? job!.releaseAt : d.createdAt, approvedAt: order.approvedAt, readyAt: order.readyAt,
    assignedAt: job!.assignedAt, acceptedAt: job!.acceptedAt, pickedUpAt: job!.pickedUpAt, departedAt: job!.departedAt, deliveredAt: job!.deliveredAt, promisedTo: job!.promisedTo,
    failureReason: job!.failureReason, redeliveries: job!.redeliveries, complaints: complaintsOf.get(d.id) ?? 0, rating: order.reviews[0]?.rating ?? null,
  }));
}

export async function getAnalytics(restaurantId: string, input: z.infer<typeof periodQuery>) {
  const { period, timezone, currency, name } = await readPeriod(restaurantId, input);
  const facts = await deliveryFacts(restaurantId, period);
  const days: string[] = [];
  const last = localDay(new Date(Math.min(period.end.getTime() - 1, Date.now())), timezone);
  for (let day = localDay(period.start, timezone); day <= last && days.length < 400; day = addDays(day, 1)) days.push(day);
  return {
    currency, restaurant: name, period: { key: period.key, from: period.from, to: period.to }, capped: facts.length === MOST,
    ...analyseDeliveries(facts, days, (at) => ({ day: localDay(at, timezone), hour: getZonedParts(at, timezone).hour })),
  };
}
export type DeliveryAnalytics = Awaited<ReturnType<typeof getAnalytics>>;
