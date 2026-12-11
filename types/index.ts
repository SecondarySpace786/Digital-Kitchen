import type { UserRole } from "@prisma/client";
import type { AuthMode } from "@/lib/auth-mode";

export interface TenantSession {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  authMode: AuthMode;
  restaurantId: string | null;
  restaurantSlug: string | null;
  restaurantName: string | null;
}

export interface DashboardOverviewData {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    logoUrl?: string | null;
    currency: string;
    timezone: string;
    subscriptionTier: string;
    subscriptionStatus: string;
    wifiSsid: string | null;
  };
  metrics: {
    totalTables: number;
    occupiedTables: number;
    menuItemsCount: number;
    staffCount: number;
    kitchenStationsCount: number;
    activeOrdersCount: number;
    openRequestsCount: number;
    todayRevenue: number;
  };
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string;
    createdAt: string;
    userName: string;
    userRole: UserRole;
  }>;
  stations: Array<{
    id: string;
    name: string;
    code: string;
    color: string;
    isActive: boolean;
  }>;
  tablesPreview: Array<{
    id: string;
    number: string;
    name: string | null;
    capacity: number;
    zone: string;
    status: "AVAILABLE" | "OCCUPIED" | "RESERVED" | "NEEDS_CLEANING";
    assignedWaiterName: string | null;
  }>;
  analytics: {
    revenue7Days: Array<{
      dateLabel: string;
      revenue: number;
      orders: number;
    }>;
    topDishes: Array<{
      name: string;
      quantity: number;
      revenue: number;
    }>;
    peakHourLabel: string;
    zReport: {
      ordersToday: number;
      grossSales: number;
      discountsToday: number;
      tipsToday: number;
      netCollected: number;
      byMethod: Array<{ method: string; total: number; count: number }>;
    };
  };
}
