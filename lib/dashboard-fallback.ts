import type { DashboardOverviewData } from "@/types";
import type { RestaurantSettingsData } from "@/features/settings/RestaurantSettingsForm";

/**
 * Pure in-memory fallback dashboard overview used when running in temporary PIN mode
 * without a connected PostgreSQL database or provisioned restaurant record.
 * Never persisted to PostgreSQL.
 */
export function createEmptyDashboardOverview(): DashboardOverviewData {
  return {
    restaurant: {
      id: "pin-workspace",
      name: "Smart Restaurant OS",
      slug: "workspace",
      currency: "USD",
      timezone: "UTC",
      subscriptionTier: "STARTER",
      subscriptionStatus: "ACTIVE",
      wifiSsid: null,
    },
    metrics: {
      totalTables: 0,
      occupiedTables: 0,
      menuItemsCount: 0,
      staffCount: 1,
      kitchenStationsCount: 0,
      activeOrdersCount: 0,
      openRequestsCount: 0,
      todayRevenue: 0,
    },
    recentActivity: [],
    stations: [],
    tablesPreview: [],
    live: {
      ordersByStatus: { PENDING_APPROVAL: 0, APPROVED: 0, PREPARING: 0, READY: 0 },
      activeOrders: [],
      tableStatusCounts: { AVAILABLE: 0, OCCUPIED: 0, RESERVED: 0, NEEDS_CLEANING: 0 },
      bookings: { today: 0, seated: 0, waitlist: 0, upcoming: [] },
      deliveries: { active: 0, deliveredToday: 0, avgMinutes: null },
      reviews: { average: null, count30d: 0 },
      customers: { total: 0, newToday: 0 },
      staffOnShift: 0,
      avgTicketMinutes: null,
    },
    analytics: {
      revenue7Days: [],
      topDishes: [],
      peakHourLabel: "No orders yet",
      hourlyOrdersToday: Array.from({ length: 24 }, () => 0),
      zReport: {
        ordersToday: 0,
        grossSales: 0,
        discountsToday: 0,
        tipsToday: 0,
        netCollected: 0,
        byMethod: [],
      },
    },
  };
}

/**
 * Pure in-memory fallback settings object used when viewing settings without a DB workspace.
 */
export function createEmptyRestaurantSettings(): RestaurantSettingsData {
  return {
    id: "pin-workspace",
    name: "Smart Restaurant OS",
    slug: "workspace",
    description: null,
    phone: null,
    email: null,
    address: null,
    logoUrl: null,
    coverImageUrl: null,
    currency: "USD",
    timezone: "UTC",
    openingTime: "11:00",
    closingTime: "23:00",
    openingDays: "Mon - Sun",
    wifiSsid: null,
    wifiPassword: null,
    taxRate: 0,
    serviceChargeRate: 0,
    subscriptionTier: "STARTER",
    subscriptionStatus: "ACTIVE",
  };
}
