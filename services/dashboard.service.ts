import { prisma } from "@/lib/prisma";
import { NotFoundError } from "@/lib/errors";
import type { DashboardOverviewData } from "@/types";

const ACTIVE_ORDER_STATUSES = [
  "PENDING_APPROVAL",
  "APPROVED",
  "PREPARING",
  "READY",
] as const;

const ACTIVE_DELIVERY_STATUSES = [
  "PENDING",
  "PREPARING",
  "READY_FOR_PICKUP",
  "ASSIGNED",
  "PICKED_UP",
  "ON_THE_WAY",
] as const;

type LiveSnapshot = DashboardOverviewData["live"];

function averageMinutes(pairs: Array<[Date | null, Date | null]>) {
  const durations = pairs
    .filter((pair): pair is [Date, Date] => Boolean(pair[0] && pair[1]))
    .map(([start, end]) => (end.getTime() - start.getTime()) / 60000)
    .filter((minutes) => minutes >= 0 && minutes < 24 * 60);
  if (durations.length === 0) return null;
  return Math.round(durations.reduce((sum, m) => sum + m, 0) / durations.length);
}

/**
 * Read-only "right now" view of the floor: order queue, tables, bookings,
 * deliveries, guest sentiment and staffing. Every query is tenant-scoped.
 */
async function getLiveOperationsSnapshot(
  restaurantId: string,
  startOfDay: Date
): Promise<LiveSnapshot> {
  const endOfDay = new Date(startOfDay);
  endOfDay.setDate(endOfDay.getDate() + 1);
  const thirtyDaysAgo = new Date(startOfDay);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [
    statusGroups,
    activeOrders,
    tableGroups,
    bookingsToday,
    waitlistCount,
    activeDeliveries,
    deliveredToday,
    reviewAgg,
    customersTotal,
    customersNewToday,
    staffOnShift,
    ticketTimesToday,
  ] = await Promise.all([
    prisma.order.groupBy({
      by: ["status"],
      where: { restaurantId, status: { in: [...ACTIVE_ORDER_STATUSES] } },
      _count: { _all: true },
    }),
    prisma.order.findMany({
      where: { restaurantId, status: { in: [...ACTIVE_ORDER_STATUSES] } },
      orderBy: [{ createdAt: "asc" }],
      take: 6,
      select: {
        id: true,
        orderNumber: true,
        orderType: true,
        status: true,
        priority: true,
        totalAmount: true,
        createdAt: true,
        guestName: true,
        table: { select: { number: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.table.groupBy({
      by: ["status"],
      where: { restaurantId, isActive: true },
      _count: { _all: true },
    }),
    prisma.tableBooking.findMany({
      where: {
        restaurantId,
        type: "RESERVATION",
        reservedFor: { gte: startOfDay, lt: endOfDay },
        status: { notIn: ["CANCELLED"] },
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
      where: {
        restaurantId,
        type: "WAITLIST",
        status: { in: ["WAITING", "READY"] },
      },
    }),
    prisma.delivery.count({
      where: { restaurantId, status: { in: [...ACTIVE_DELIVERY_STATUSES] } },
    }),
    prisma.delivery.findMany({
      where: {
        restaurantId,
        status: "DELIVERED",
        actualDeliveryAt: { gte: startOfDay },
      },
      select: { createdAt: true, actualDeliveryAt: true },
    }),
    prisma.review.aggregate({
      where: { restaurantId, createdAt: { gte: thirtyDaysAgo } },
      _avg: { rating: true },
      _count: { _all: true },
    }),
    prisma.customer.count({ where: { restaurantId } }),
    prisma.customer.count({
      where: { restaurantId, createdAt: { gte: startOfDay } },
    }),
    prisma.staffShift.count({
      where: { restaurantId, clockOutAt: null },
    }),
    prisma.order.findMany({
      where: {
        restaurantId,
        createdAt: { gte: startOfDay },
        readyAt: { not: null },
      },
      select: { createdAt: true, readyAt: true },
      take: 200,
    }),
  ]);

  const ordersByStatus = {
    PENDING_APPROVAL: 0,
    APPROVED: 0,
    PREPARING: 0,
    READY: 0,
  };
  for (const group of statusGroups) {
    if (group.status in ordersByStatus) {
      ordersByStatus[group.status as keyof typeof ordersByStatus] =
        group._count._all;
    }
  }

  const tableStatusCounts = {
    AVAILABLE: 0,
    OCCUPIED: 0,
    RESERVED: 0,
    NEEDS_CLEANING: 0,
  };
  for (const group of tableGroups) {
    tableStatusCounts[group.status] = group._count._all;
  }

  const now = Date.now();
  const upcomingBookings = bookingsToday.filter(
    (b) =>
      b.reservedFor &&
      b.reservedFor.getTime() >= now - 15 * 60000 &&
      b.status !== "SEATED"
  );

  return {
    ordersByStatus,
    activeOrders: activeOrders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      orderType: order.orderType,
      status: order.status,
      priority: order.priority,
      totalAmount: Number(order.totalAmount),
      createdAt: order.createdAt.toISOString(),
      tableNumber: order.table?.number ?? null,
      guestName: order.guestName,
      itemsCount: order._count.items,
    })),
    tableStatusCounts,
    bookings: {
      today: bookingsToday.length,
      seated: bookingsToday.filter((b) => b.status === "SEATED").length,
      waitlist: waitlistCount,
      upcoming: upcomingBookings.slice(0, 4).map((b) => ({
        id: b.id,
        guestName: b.guestName,
        partySize: b.partySize,
        reservedFor: b.reservedFor?.toISOString() ?? null,
        status: b.status,
        tableNumber: b.tableNumber,
      })),
    },
    deliveries: {
      active: activeDeliveries,
      deliveredToday: deliveredToday.length,
      avgMinutes: averageMinutes(
        deliveredToday.map((d) => [d.createdAt, d.actualDeliveryAt])
      ),
    },
    reviews: {
      average:
        reviewAgg._avg.rating === null
          ? null
          : Number(reviewAgg._avg.rating.toFixed(2)),
      count30d: reviewAgg._count._all,
    },
    customers: { total: customersTotal, newToday: customersNewToday },
    staffOnShift,
    avgTicketMinutes: averageMinutes(
      ticketTimesToday.map((o) => [o.createdAt, o.readyAt])
    ),
  };
}

/**
 * Loads tenant-scoped operational metrics and recent activity for the restaurant dashboard.
 */
export async function getRestaurantDashboardOverview(
  restaurantId: string
): Promise<DashboardOverviewData> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      id: true,
      name: true,
      slug: true,
      logoUrl: true,
      currency: true,
      timezone: true,
      subscriptionTier: true,
      subscriptionStatus: true,
      wifiSsid: true,
      kitchenStations: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          name: true,
          code: true,
          color: true,
          isActive: true,
        },
      },
      activityLogs: {
        orderBy: { createdAt: "desc" },
        take: 8,
        include: {
          user: { select: { name: true, role: true } },
        },
      },
      tables: {
        where: { isActive: true },
        orderBy: { number: "asc" },
        take: 48,
        include: {
          assignedWaiter: { select: { name: true } },
        },
      },
      _count: {
        select: {
          menuItems: true,
        },
      },
    },
  });

  if (!restaurant) {
    throw new NotFoundError("Restaurant workspace not found.");
  }

  const [
    totalTables,
    occupiedTables,
    staffCount,
    activeOrdersCount,
    openRequestsCount,
  ] = await Promise.all([
    prisma.table.count({ where: { restaurantId, isActive: true } }),
    prisma.table.count({
      where: { restaurantId, isActive: true, status: "OCCUPIED" },
    }),
    prisma.user.count({ where: { restaurantId, isActive: true } }),
    prisma.order.count({
      where: { restaurantId, status: { in: [...ACTIVE_ORDER_STATUSES] } },
    }),
    prisma.serviceRequest.count({
      where: { restaurantId, status: { in: ["OPEN", "ACKNOWLEDGED"] } },
    }),
  ]);
  const sevenDaysAgo = new Date(startOfDay);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

  const live = await getLiveOperationsSnapshot(restaurantId, startOfDay);

  const [
    revenueAgg,
    paymentsLast7Days,
    ordersLast7Days,
  ] = await Promise.all([
    prisma.payment.aggregate({
      where: {
        restaurantId,
        status: "SUCCEEDED",
        createdAt: { gte: startOfDay },
      },
      _sum: { totalPaid: true },
    }),
    prisma.payment.findMany({
      where: {
        restaurantId,
        status: "SUCCEEDED",
        createdAt: { gte: sevenDaysAgo },
      },
      select: {
        amount: true,
        tipAmount: true,
        totalPaid: true,
        method: true,
        createdAt: true,
      },
    }),
    prisma.order.findMany({
      where: {
        restaurantId,
        status: { not: "CANCELLED" },
        createdAt: { gte: sevenDaysAgo },
      },
      select: {
        id: true,
        status: true,
        totalAmount: true,
        discountAmount: true,
        createdAt: true,
        payments: {
          where: { status: "SUCCEEDED" },
          select: { id: true, totalPaid: true },
        },
        items: {
          select: {
            nameSnapshot: true,
            quantity: true,
            unitPrice: true,
          },
        },
      },
    }),
  ]);

  const dayMap = new Map<
    string,
    { dateLabel: string; revenue: number; orders: number }
  >();
  for (let i = 0; i < 7; i++) {
    const d = new Date(sevenDaysAgo);
    d.setDate(sevenDaysAgo.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    dayMap.set(key, { dateLabel: label, revenue: 0, orders: 0 });
  }

  for (const pay of paymentsLast7Days) {
    const key = pay.createdAt.toISOString().slice(0, 10);
    const bucket = dayMap.get(key);
    if (bucket) {
      bucket.revenue = Number(
        (bucket.revenue + Number(pay.totalPaid)).toFixed(2)
      );
    }
  }

  const dishMap = new Map<string, { quantity: number; revenue: number }>();
  const hourCounts = new Map<number, number>();
  let ordersToday = 0;
  let grossSales = 0;
  let discountsToday = 0;
  let unpaidCompletedTodayRevenue = 0;
  const hourlyOrdersToday: number[] = Array.from({ length: 24 }, () => 0);

  for (const ord of ordersLast7Days) {
    const key = ord.createdAt.toISOString().slice(0, 10);
    const bucket = dayMap.get(key);
    if (bucket) {
      bucket.orders += 1;
      if (ord.payments.length === 0 && ord.status === "COMPLETED") {
        bucket.revenue = Number(
          (bucket.revenue + Number(ord.totalAmount)).toFixed(2)
        );
      }
    }

    const hr = ord.createdAt.getHours();
    hourCounts.set(hr, (hourCounts.get(hr) ?? 0) + 1);

    if (ord.createdAt >= startOfDay) {
      hourlyOrdersToday[hr] += 1;
      ordersToday += 1;
      grossSales += Number(ord.totalAmount);
      discountsToday += Number(ord.discountAmount ?? 0);
      if (ord.payments.length === 0 && ord.status !== "PENDING_APPROVAL") {
        unpaidCompletedTodayRevenue += Number(ord.totalAmount);
      }
    }

    for (const item of ord.items) {
      const prev = dishMap.get(item.nameSnapshot) ?? {
        quantity: 0,
        revenue: 0,
      };
      dishMap.set(item.nameSnapshot, {
        quantity: prev.quantity + item.quantity,
        revenue: Number(
          (prev.revenue + Number(item.unitPrice) * item.quantity).toFixed(2)
        ),
      });
    }
  }

  const topDishes = Array.from(dishMap.entries())
    .map(([name, stats]) => ({ name, ...stats }))
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 5);

  let peakHour = -1;
  let peakCount = 0;
  for (const [hr, count] of hourCounts.entries()) {
    if (count > peakCount) {
      peakCount = count;
      peakHour = hr;
    }
  }
  const formatHour = (h: number) => {
    const suffix = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12} ${suffix}`;
  };
  const peakHourLabel =
    peakHour >= 0
      ? `${formatHour(peakHour)} – ${formatHour((peakHour + 1) % 24)} (${peakCount} orders)`
      : "No orders yet";

  const todayPayments = paymentsLast7Days.filter(
    (p) => p.createdAt >= startOfDay
  );
  const methodMap = new Map<string, { total: number; count: number }>();
  let tipsToday = 0;
  let netCollected = 0;
  for (const p of todayPayments) {
    tipsToday += Number(p.tipAmount);
    netCollected += Number(p.totalPaid);
    const prev = methodMap.get(p.method) ?? { total: 0, count: 0 };
    methodMap.set(p.method, {
      total: Number((prev.total + Number(p.totalPaid)).toFixed(2)),
      count: prev.count + 1,
    });
  }

  const {
    kitchenStations,
    activityLogs: recentLogs,
    tables: tablesPreview,
    _count,
    ...restaurantInfo
  } = restaurant;

  return {
    restaurant: restaurantInfo,
    metrics: {
      totalTables,
      occupiedTables,
      menuItemsCount: _count.menuItems,
      staffCount,
      kitchenStationsCount: kitchenStations.length,
      activeOrdersCount,
      openRequestsCount,
      todayRevenue: Number(
        (
          Number(revenueAgg._sum.totalPaid ?? 0) + unpaidCompletedTodayRevenue
        ).toFixed(2)
      ),
    },
    recentActivity: recentLogs.map((log) => ({
      id: log.id,
      action: log.action,
      entityType: log.entityType,
      createdAt: log.createdAt.toISOString(),
      userName: log.user.name,
      userRole: log.user.role,
    })),
    stations: kitchenStations,
    tablesPreview: tablesPreview.map((table) => ({
      id: table.id,
      number: table.number,
      name: table.name,
      capacity: table.capacity,
      zone: table.zone,
      status: table.status,
      assignedWaiterName: table.assignedWaiter?.name ?? null,
    })),
    live,
    analytics: {
      revenue7Days: Array.from(dayMap.values()),
      topDishes,
      peakHourLabel,
      hourlyOrdersToday,
      zReport: {
        ordersToday,
        grossSales: Number(grossSales.toFixed(2)),
        discountsToday: Number(discountsToday.toFixed(2)),
        tipsToday: Number(tipsToday.toFixed(2)),
        netCollected: Number(netCollected.toFixed(2)),
        byMethod: Array.from(methodMap.entries()).map(([method, stats]) => ({
          method,
          ...stats,
        })),
      },
    },
  };
}

/**
 * Loads platform-level metrics and tenant list for the Super Admin dashboard.
 */
export async function getSuperAdminPlatformOverview() {
  const [totalRestaurants, activeRestaurants, totalUsers, totalOrders, restaurants] =
    await Promise.all([
      prisma.restaurant.count(),
      prisma.restaurant.count({ where: { isActive: true } }),
      prisma.user.count(),
      prisma.order.count(),
      prisma.restaurant.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
        include: {
          _count: {
            select: {
              users: true,
              tables: true,
              orders: true,
            },
          },
        },
      }),
    ]);

  return {
    metrics: {
      totalRestaurants,
      activeRestaurants,
      totalUsers,
      totalOrders,
    },
    restaurants: restaurants.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      email: r.email,
      currency: r.currency,
      subscriptionTier: r.subscriptionTier,
      subscriptionStatus: r.subscriptionStatus,
      isActive: r.isActive,
      createdAt: r.createdAt.toISOString(),
      staffCount: r._count.users,
      tableCount: r._count.tables,
      orderCount: r._count.orders,
    })),
  };
}
