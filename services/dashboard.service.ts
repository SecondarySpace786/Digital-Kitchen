import { prisma } from "@/lib/prisma";
import { NotFoundError } from "@/lib/errors";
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
        take: 8,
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
  const revenueAgg = await prisma.payment.aggregate({
    where: {
      restaurantId,
      status: "SUCCEEDED",
      createdAt: { gte: startOfDay },
    },
    _sum: { totalPaid: true },
  });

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
      todayRevenue: Number(revenueAgg._sum.totalPaid ?? 0),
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
