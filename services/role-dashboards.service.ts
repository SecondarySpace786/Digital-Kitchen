import "server-only";
import { REAL_REQUEST } from "@/lib/cx/service-requests";
import type { Prisma } from "@prisma/client";
import { can } from "@/lib/access";
import { RIDER_CASH } from "@/services/delivery/cash.service";
import { orderStatusLabel, placeLabel } from "@/lib/order-place";
import { prisma } from "@/lib/prisma";
import { orderScope, tableScope } from "@/lib/scope";
import { startOfZonedDay, safeTimeZone } from "@/lib/timezone";
import type { TenantSession } from "@/types";

type Viewer = TenantSession & { restaurantId: string };

async function getVenue(restaurantId: string) {
  const venue = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { currency: true, timezone: true, slug: true },
  });
  const timeZone = safeTimeZone(venue?.timezone ?? "UTC");
  return {
    currency: venue?.currency ?? "PKR",
    slug: venue?.slug ?? "",
    timeZone,
    today: startOfZonedDay(new Date(), timeZone),
    tomorrow: startOfZonedDay(new Date(), timeZone, 1),
  };
}

/** Where an order belongs, for card titles. */
const placeName = (order: { table: { number: string } | null; orderType: string }) => placeLabel(order.orderType, order.table?.number);

const orderSummarySelect = {
  id: true,
  orderNumber: true,
  status: true,
  orderType: true,
  createdAt: true,
  readyAt: true,
  table: { select: { number: true } },
  items: { select: { quantity: true, nameSnapshot: true } },
} satisfies Prisma.OrderSelect;

function toOrderSummary(
  order: Prisma.OrderGetPayload<{ select: typeof orderSummarySelect }>
) {
  return {
    id: order.id,
    status: order.status,
    statusLabel: orderStatusLabel(order.status, order.orderType),
    place: placeName(order),
    summary: order.items.map((i) => `${i.quantity} × ${i.nameSnapshot}`).join(", "),
    since: (order.status === "READY" && order.readyAt ? order.readyAt : order.createdAt).toISOString(),
  };
}

async function listActiveOrders(where: Prisma.OrderWhereInput) {
  const orders = await prisma.order.findMany({
    where: { ...where, status: { in: ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY"] } },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: orderSummarySelect,
  });
  return orders.map(toOrderSummary);
}

async function listOpenCalls(restaurantId: string, table: Prisma.TableWhereInput) {
  const calls = await prisma.serviceRequest.findMany({
    where: { restaurantId, status: { in: ["OPEN", "ACKNOWLEDGED"] }, table, ...REAL_REQUEST },
    orderBy: { createdAt: "asc" },
    include: { table: { select: { number: true } } },
  });
  return calls.map((call) => ({
    id: call.id,
    tableNumber: call.table.number,
    type: call.type,
    status: call.status,
    note: call.message,
    since: call.createdAt.toISOString(),
  }));
}

export async function getManagerDashboardData(restaurantId: string) {
  const venue = await getVenue(restaurantId);
  const [orders, calls, tables, staffOnShift, waitingGuests, deliveries, revenue] =
    await Promise.all([
      listActiveOrders({ restaurantId }),
      listOpenCalls(restaurantId, {}),
      prisma.table.findMany({
        where: { restaurantId, isActive: true },
        select: { status: true, assignedWaiterId: true },
      }),
      prisma.staffShift.count({ where: { restaurantId, clockOutAt: null } }),
      prisma.tableBooking.count({ where: { restaurantId, type: "WAITLIST", status: "WAITING" } }),
      prisma.delivery.findMany({
        where: { restaurantId, status: { notIn: ["DELIVERED", "CANCELLED", "FAILED"] } },
        select: { riderId: true },
      }),
      prisma.payment.aggregate({
        where: { restaurantId, status: "SUCCEEDED", createdAt: { gte: venue.today } },
        _sum: { totalPaid: true },
      }),
    ]);

  return {
    currency: venue.currency,
    approvals: orders.filter((o) => o.status === "PENDING_APPROVAL"),
    ready: orders.filter((o) => o.status === "READY"),
    calls,
    stats: {
      activeOrders: orders.length,
      inKitchen: orders.filter((o) => o.status === "APPROVED" || o.status === "PREPARING").length,
      occupiedTables: tables.filter((t) => t.status === "OCCUPIED").length,
      dirtyTables: tables.filter((t) => t.status === "NEEDS_CLEANING").length,
      unassignedTables: tables.filter((t) => !t.assignedWaiterId).length,
      totalTables: tables.length,
      staffOnShift,
      waitingGuests,
      activeDeliveries: deliveries.length,
      unassignedDeliveries: deliveries.filter((d) => !d.riderId).length,
      todaySales: Number(revenue._sum.totalPaid ?? 0),
    },
  };
}

export async function getWaiterDashboardData(viewer: Viewer) {
  const { restaurantId } = viewer;
  const [venue, tables, orders, calls] = await Promise.all([
    getVenue(restaurantId),
    prisma.table.findMany({
      where: { restaurantId, isActive: true, ...tableScope(viewer) },
      orderBy: { number: "asc" },
      select: { id: true, number: true, zone: true, status: true, qrCodeToken: true },
    }),
    listActiveOrders({ restaurantId, tableId: { not: null }, ...orderScope(viewer) }),
    listOpenCalls(restaurantId, tableScope(viewer)),
  ]);

  return {
    canApprove: can(viewer, "orders.approve"),
    calls,
    ready: orders.filter((o) => o.status === "READY"),
    pending: orders.filter((o) => o.status !== "READY"),
    tables: tables.map(({ qrCodeToken, ...table }) => ({
      ...table,
      menuUrl:
        can(viewer, "orders.create") && venue.slug ? `/r/${venue.slug}/t/${qrCodeToken}` : null,
    })),
  };
}

export async function getCashierDashboardData(restaurantId: string) {
  const venue = await getVenue(restaurantId);
  const [unpaid, payments] = await Promise.all([
    prisma.order.findMany({
      where: { restaurantId, status: { in: ["APPROVED", "PREPARING", "READY", "SERVED"] } },
      orderBy: { createdAt: "asc" },
      take: 100,
      include: {
        table: { select: { number: true } },
        payments: { where: { status: "SUCCEEDED" }, select: { amount: true } },
      },
    }),
    prisma.payment.findMany({
      where: { restaurantId, status: "SUCCEEDED", createdAt: { gte: venue.today } },
      select: { method: true, totalPaid: true, tipAmount: true, provider: true },
    }),
  ]);

  const bills = unpaid
    .map((order) => {
      const paid = order.payments.reduce((sum, p) => sum + Number(p.amount), 0);
      return {
        id: order.id,
        orderNumber: order.orderNumber,
        place: placeName(order),
        status: order.status,
        statusLabel: orderStatusLabel(order.status, order.orderType).toLowerCase(),
        paid,
        remaining: Math.max(0, Number((Number(order.totalAmount) - paid).toFixed(2))),
      };
    })
    .filter((bill) => bill.remaining > 0.01);

  const total = (rows: typeof payments) => rows.reduce((sum, p) => sum + Number(p.totalPaid), 0);

  return {
    currency: venue.currency,
    stats: {
      // Cash at a rider's door is not in the drawer until the rider hands it in.
      cash: total(payments.filter((p) => p.method === "CASH" && p.provider !== RIDER_CASH)),
      digital: total(payments.filter((p) => p.method !== "CASH")),
      tips: payments.reduce((sum, p) => sum + Number(p.tipAmount), 0),
    },
    bills,
  };
}

/** A rider account is linked to its rider profile by employee ID = rider code. */
export async function getRiderDashboardData(viewer: Viewer) {
  const { restaurantId, riderCode } = viewer;
  const [venue, rider] = await Promise.all([
    getVenue(restaurantId),
    riderCode
      ? prisma.deliveryRider.findFirst({
          where: { restaurantId, riderCode, isActive: true },
          select: { id: true, riderCode: true },
        })
      : null,
  ]);

  const deliveries = rider
    ? await prisma.delivery.findMany({
        where: { restaurantId, riderId: rider.id },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: { order: { select: { orderNumber: true } } },
      })
    : [];

  const stops = deliveries.map((d) => ({
    id: d.id,
    orderNumber: d.order.orderNumber,
    customerName: d.customerName,
    customerPhone: d.customerPhone,
    address: d.deliveryAddress,
    status: d.status,
    total: Number(d.orderAmount) + Number(d.deliveryFee),
    paid: d.paymentStatus === "SUCCEEDED",
    createdAt: d.createdAt.toISOString(),
  }));

  return {
    linked: !!rider,
    riderCode: rider?.riderCode ?? "",
    currency: venue.currency,
    active: stops.filter((d) => !["DELIVERED", "CANCELLED", "FAILED"].includes(d.status)).reverse(),
    delivered: stops.filter((d) => d.status === "DELIVERED").slice(0, 10),
  };
}

export async function getReceptionDashboardData(viewer: TenantSession & { restaurantId: string }) {
  const { restaurantId } = viewer;
  const venue = await getVenue(restaurantId);
  const [bookings, freeTables] = await Promise.all([
    prisma.tableBooking.findMany({
      where: {
        restaurantId,
        status: { in: ["WAITING", "CONFIRMED", "READY"] },
        OR: [
          { reservedFor: { gte: venue.today, lt: venue.tomorrow } },
          { reservedFor: null, createdAt: { gte: venue.today } },
        ],
      },
      orderBy: [{ reservedFor: "asc" }, { createdAt: "asc" }],
    }),
    prisma.table.findMany({
      where: { restaurantId, isActive: true, status: "AVAILABLE", ...tableScope(viewer) },
      orderBy: { number: "asc" },
      select: { number: true, capacity: true },
    }),
  ]);

  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: venue.timeZone,
  });

  return {
    freeTables,
    bookings: bookings.map((b) => ({
      id: b.id,
      guestName: b.guestName,
      guestPhone: b.guestPhone,
      partySize: b.partySize,
      type: b.type,
      status: b.status,
      tableNumber: b.tableNumber,
      time: b.reservedFor ? time.format(b.reservedFor) : null,
      createdAt: b.createdAt.toISOString(),
      notes: b.notes,
    })),
  };
}

export async function getCleaningDashboardData(viewer: TenantSession & { restaurantId: string }) {
  const tables = await prisma.table.findMany({
    where: { restaurantId: viewer.restaurantId, isActive: true, ...tableScope(viewer) },
    orderBy: { updatedAt: "asc" },
    select: { id: true, number: true, zone: true, capacity: true, status: true, updatedAt: true },
  });

  return {
    total: tables.length,
    available: tables.filter((t) => t.status === "AVAILABLE").length,
    toClean: tables
      .filter((t) => t.status === "NEEDS_CLEANING")
      .map(({ updatedAt, ...table }) => ({ ...table, since: updatedAt.toISOString() })),
  };
}
