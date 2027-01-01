import type { BookingStatus, DeliveryStatus } from "@prisma/client";
import { demoPhone } from "../config";
import type { GeneratorContext } from "../context";
import { DEMO_REVIEWS } from "../seed-data";
import type { OrderRef } from "./orders";
import { personName, staffOf } from "./setup";

const DAY = 86_400_000;
const SLOT_HOURS = [13, 15, 19, 21];
const OCCASIONS = ["Birthday dinner", "Family gathering", "Anniversary", "Window seat", "VIP guest", "Office lunch"];

export function reservations(ctx: GeneratorContext) {
  const { world, rng, restaurantId, now } = ctx;
  const tables = world.table;
  const taken = new Set<string>();
  const add = (row: Omit<(typeof world.tableBooking)[number], "id" | "restaurantId" | "guestName" | "guestPhone">) => {
    const n = world.tableBooking.length;
    world.tableBooking.push({ id: ctx.id("booking"), restaurantId, guestName: personName(ctx), guestPhone: demoPhone(200_000 + n), ...row });
  };

  for (let i = 0; i < 15; i++) {
    add({ type: "WAITLIST", status: "WAITING", partySize: rng.int(2, 6), notes: rng.chance(0.3) ? "Walk-in" : null, createdAt: new Date(now.getTime() - (15 - i) * 4 * 60_000) });
  }

  // One booking per table per sitting, and never more guests than it seats.
  for (let attempt = 0; world.tableBooking.length < ctx.counts.reservations && attempt < ctx.counts.reservations * 10; attempt++) {
    const offset = rng.int(-Math.min(30, ctx.days), 14);
    const table = rng.pick(tables);
    const hour = rng.pick(SLOT_HOURS);
    const key = `${table.number}|${offset}|${hour}`;
    if (taken.has(key)) continue;
    taken.add(key);
    const reservedFor = new Date(ctx.at(-Math.min(offset, 0), 0).getTime());
    const day = new Date(now.getTime() + offset * DAY);
    day.setUTCHours(hour - 5, rng.pick([0, 30]), 0, 0);
    reservedFor.setTime(day.getTime());
    const past = reservedFor.getTime() < now.getTime();
    const status: BookingStatus = past ? (rng.chance(0.75) ? "SEATED" : "CANCELLED") : rng.chance(0.85) ? "CONFIRMED" : "CANCELLED";
    add({
      type: "RESERVATION",
      status,
      partySize: rng.int(2, table.capacity ?? 4),
      tableNumber: table.number,
      reservedFor,
      notes: past && status === "CANCELLED" && rng.chance(0.5) ? "No-show" : rng.chance(0.35) ? rng.pick(OCCASIONS) : null,
      createdAt: new Date(Math.min(reservedFor.getTime() - rng.int(1, 6) * DAY, now.getTime())),
    });
    const soon = !past && status === "CONFIRMED" && reservedFor.getTime() - now.getTime() < 2 * 3_600_000;
    if (soon && table.status === "AVAILABLE") table.status = "RESERVED";
  }
  // The floor always has something to seat from a booking.
  for (const table of tables.filter((t) => t.status === "AVAILABLE").slice(0, Math.ceil(tables.length * 0.1))) {
    table.status = "RESERVED";
    add({ type: "RESERVATION", status: "CONFIRMED", partySize: rng.int(2, table.capacity ?? 4), tableNumber: table.number, reservedFor: new Date(now.getTime() + rng.int(20, 90) * 60_000) });
  }
}

const HISTORY: Record<DeliveryStatus, DeliveryStatus[]> = {
  PENDING: ["PENDING"],
  PREPARING: ["PENDING", "PREPARING"],
  READY_FOR_PICKUP: ["PENDING", "PREPARING", "READY_FOR_PICKUP"],
  ASSIGNED: ["PENDING", "PREPARING", "ASSIGNED"],
  PICKED_UP: ["PENDING", "PREPARING", "ASSIGNED", "PICKED_UP"],
  ON_THE_WAY: ["PENDING", "PREPARING", "ASSIGNED", "PICKED_UP", "ON_THE_WAY"],
  DELIVERED: ["PENDING", "PREPARING", "ASSIGNED", "PICKED_UP", "ON_THE_WAY", "DELIVERED"],
  CANCELLED: ["PENDING", "CANCELLED"],
  FAILED: ["PENDING", "ASSIGNED", "ON_THE_WAY", "FAILED"],
};

export function deliveries(ctx: GeneratorContext) {
  const { world, rng, restaurantId } = ctx;
  const riderStaff = staffOf(ctx, "RIDER");
  const riders = Array.from({ length: 6 }, (_, i) => {
    const id = ctx.id("rider");
    const riderCode = `DR-${String(i + 1).padStart(2, "0")}`;
    world.deliveryRider.push({ id, restaurantId, riderCode, name: riderStaff[i]?.name ?? personName(ctx), phone: demoPhone(3000 + i), vehicleType: "Motorcycle", availability: i === 5 ? "OFFLINE" : i % 2 ? "BUSY" : "AVAILABLE" });
    return id;
  });

  const rows = ((ctx.shared.orders ?? []) as OrderRef[]).filter((o) => o.orderType === "DELIVERY");
  rows.forEach((order, i) => {
    const status: DeliveryStatus =
      order.status === "COMPLETED" ? "DELIVERED"
      : order.status === "CANCELLED" ? (i % 3 === 0 ? "FAILED" : "CANCELLED")
      : order.status === "SERVED" ? "ON_THE_WAY"
      : order.status === "READY" ? "ASSIGNED"
      : order.status === "PREPARING" ? "PREPARING" : "PENDING";
    const id = ctx.id("delivery");
    const estimated = 35;
    const late = rng.chance(0.12);
    const address = world.order.find((o) => o.id === order.id)!.deliveryAddress!;
    const unassigned = status === "PENDING" || status === "PREPARING";
    world.delivery.push({
      id,
      restaurantId,
      orderId: order.id,
      riderId: unassigned ? null : riders[i % 5],
      deliveryCode: order.orderNumber.replace("ORD-", "DEL-"),
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      deliveryAddress: address,
      orderAmount: order.totalAmount,
      deliveryFee: order.deliveryFee,
      paymentMethod: order.paymentMethod,
      paymentStatus: status === "DELIVERED" ? "SUCCEEDED" : "PENDING",
      status,
      estimatedMinutes: estimated,
      estimatedDeliveryAt: new Date(order.createdAt.getTime() + estimated * 60_000),
      actualDeliveryAt: status === "DELIVERED" ? new Date(order.createdAt.getTime() + (late ? rng.int(50, 70) : rng.int(24, 34)) * 60_000) : null,
      notes: status === "FAILED" ? "Customer not reachable" : null,
      createdAt: order.createdAt,
    });
    // Only recent deliveries keep a step-by-step timeline.
    if (i >= rows.length - 80) {
      HISTORY[status].forEach((step, n) =>
        world.deliveryStatusHistory.push({ id: ctx.id("deliverystep"), deliveryId: id, status: step, createdAt: new Date(order.createdAt.getTime() + n * 5 * 60_000) })
      );
      if (status === "ON_THE_WAY") world.deliveryMessage.push({ id: ctx.id("message"), deliveryId: id, senderType: "CUSTOMER", senderName: order.customerName, message: "How long will it take?" });
    }
  });
}

export function reviews(ctx: GeneratorContext) {
  const { world, rng, restaurantId, now } = ctx;
  const visits = rng.pickMany(((ctx.shared.orders ?? []) as OrderRef[]).filter((o) => o.status === "COMPLETED"), ctx.counts.reviews);
  for (const order of visits) {
    const rating = rng.weightedPick([{ value: 5, weight: 46 }, { value: 4, weight: 28 }, { value: 3, weight: 14 }, { value: 2, weight: 7 }, { value: 1, weight: 5 }]);
    const pool = rating >= 4 ? DEMO_REVIEWS.positive : rating === 3 ? DEMO_REVIEWS.neutral : DEMO_REVIEWS.negative;
    world.review.push({ id: ctx.id("review"), restaurantId, rating, comment: rng.pick(pool), orderId: order.id, tableId: order.tableId, customerId: order.customerId, createdAt: new Date(Math.min(order.createdAt.getTime() + 90 * 60_000, now.getTime())) });
  }
  const tableId = world.table[0]?.id;
  if (tableId) world.gameSession.push({ id: ctx.id("game"), restaurantId, gameType: "TRIVIA", mode: "SAME_TABLE", hostTableId: tableId, status: "FINISHED", state: {}, winnerLabel: "Demo guests" });
}
