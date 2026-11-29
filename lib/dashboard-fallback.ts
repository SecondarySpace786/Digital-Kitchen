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
    wifiSsid: null,
    wifiPassword: null,
    taxRate: 0,
    serviceChargeRate: 0,
    subscriptionTier: "STARTER",
    subscriptionStatus: "ACTIVE",
  };
}
