import "server-only";
import type { BookingStatus, DeliveryStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getZonedParts, startOfZonedDay } from "@/lib/timezone";
import type { DashboardOverviewData } from "@/types";

const ACTIVE_DELIVERY_STATUSES: DeliveryStatus[] = [
  "PENDING",
  "PREPARING",
  "READY_FOR_PICKUP",
  "ASSIGNED",
  "PICKED_UP",
  "ON_THE_WAY",
];
const ARRIVED_OR_GONE: BookingStatus[] = ["SEATED", "CANCELLED"];
const LATE_ARRIVAL_GRACE_MS = 15 * 60_000;
const REVIEW_WINDOW_MS = 30 * 24 * 60 * 60_000;
const UPCOMING_LIMIT = 4;

async function getOrderActivity(restaurantId: string, timeZone: string, today: Date) {
  const [statusGroups, ordersToday] = await Promise.all([
    prisma.order.groupBy({
      by: ["status"],
      where: { restaurantId, status: { in: ["PENDING_APPROVAL", "READY"] } },
      _count: { _all: true },
    }),
    prisma.order.findMany({
      where: { restaurantId, status: { not: "CANCELLED" }, createdAt: { gte: today } },
      select: { createdAt: true },
    }),
  ]);

  const countOf = (status: "PENDING_APPROVAL" | "READY") =>
    statusGroups.find((group) => group.status === status)?._count._all ?? 0;

  const hourlyOrders = Array<number>(24).fill(0);
  for (const order of ordersToday) {
    hourlyOrders[getZonedParts(order.createdAt, timeZone).hour] += 1;
  }

  return {
    alerts: { pendingApproval: countOf("PENDING_APPROVAL"), ready: countOf("READY") },
    hourlyOrders,
  };
}

async function getBookings(restaurantId: string, today: Date, tomorrow: Date, now: Date) {
  const [reservations, waitlist] = await Promise.all([
    prisma.tableBooking.findMany({
      where: {
        restaurantId,
        type: "RESERVATION",
        status: { not: "CANCELLED" },
        reservedFor: { gte: today, lt: tomorrow },
      },
      orderBy: { reservedFor: "asc" },
      select: {
        id: true,
        guestName: true,
        partySize: true,
        reservedFor: true,
        status: true,
        tableNumber: true,
      },
    }),
    prisma.tableBooking.count({
      where: { restaurantId, type: "WAITLIST", status: { in: ["WAITING", "READY"] } },
    }),
  ]);

  const upcoming = reservations
    .flatMap(({ reservedFor, ...booking }) =>
      reservedFor &&
      !ARRIVED_OR_GONE.includes(booking.status) &&
      reservedFor.getTime() >= now.getTime() - LATE_ARRIVAL_GRACE_MS
        ? [{ ...booking, reservedFor: reservedFor.toISOString() }]
        : []
    )
    .slice(0, UPCOMING_LIMIT);

  return { today: reservations.length, waitlist, upcoming };
}

async function getGuestsAndTeam(restaurantId: string, today: Date, now: Date) {
  const [activeDeliveries, deliveredToday, reviews, guests, newGuests, onShift] =
    await Promise.all([
      prisma.delivery.count({
        where: { restaurantId, status: { in: ACTIVE_DELIVERY_STATUSES } },
      }),
      prisma.delivery.count({
        where: { restaurantId, status: "DELIVERED", actualDeliveryAt: { gte: today } },
      }),
      prisma.review.aggregate({
        where: {
          restaurantId,
          createdAt: { gte: new Date(now.getTime() - REVIEW_WINDOW_MS) },
        },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      prisma.customer.count({ where: { restaurantId } }),
      prisma.customer.count({ where: { restaurantId, createdAt: { gte: today } } }),
      prisma.staffShift.findMany({
        where: { restaurantId, clockOutAt: null, user: { isActive: true } },
        distinct: ["userId"],
        select: { userId: true },
      }),
    ]);

  return {
    deliveries: { active: activeDeliveries, deliveredToday },
    reviews: { average: reviews._avg.rating, count30d: reviews._count._all },
    customers: { total: guests, newToday: newGuests },
    staffOnShift: onShift.length,
  };
}

/** Tenant-scoped "right now" figures, with "today" measured in the restaurant's time zone. */
export async function getLiveOperationsSnapshot(
  restaurantId: string,
  timeZone: string,
  now: Date = new Date()
): Promise<DashboardOverviewData["live"]> {
  const today = startOfZonedDay(now, timeZone);
  const tomorrow = startOfZonedDay(now, timeZone, 1);

  const [orderActivity, bookings, guestsAndTeam] = await Promise.all([
    getOrderActivity(restaurantId, timeZone, today),
    getBookings(restaurantId, today, tomorrow, now),
    getGuestsAndTeam(restaurantId, today, now),
  ]);

  return { ...orderActivity, bookings, ...guestsAndTeam };
}
