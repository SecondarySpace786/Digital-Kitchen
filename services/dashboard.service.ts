import { prisma } from "@/lib/prisma";
import { NotFoundError } from "@/lib/errors";
import { getLiveOperationsSnapshot } from "@/services/dashboard-live.service";
import type { DashboardOverviewData } from "@/types";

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
      openingTime: true,
      closingTime: true,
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

  const totalTables = await prisma.table.count({
    where: { restaurantId, isActive: true },
  });
  const occupiedTables = await prisma.table.count({
    where: { restaurantId, isActive: true, status: "OCCUPIED" },
  });
  const staffCount = await prisma.user.count({
    where: { restaurantId, isActive: true },
  });
  const activeOrdersCount = await prisma.order.count({
    where: {
      restaurantId,
      status: {
        in: ["PENDING_APPROVAL", "APPROVED", "PREPARING", "READY"],
      },
    },
  });
  const openRequestsCount = await prisma.serviceRequest.count({
    where: {
      restaurantId,
      status: { in: ["OPEN", "ACKNOWLEDGED"] },
    },
  });
  const live = await getLiveOperationsSnapshot(restaurantId, restaurant.timezone);
  const sevenDaysAgo = new Date(startOfDay);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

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
    live,
    tablesPreview: tablesPreview
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }))
      .map((table) => ({
      id: table.id,
      number: table.number,
      name: table.name,
      capacity: table.capacity,
      zone: table.zone,
      status: table.status,
      assignedWaiterName: table.assignedWaiter?.name ?? null,
    })),
    analytics: {
      revenue7Days: Array.from(dayMap.values()),
      topDishes,
      peakHourLabel,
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
