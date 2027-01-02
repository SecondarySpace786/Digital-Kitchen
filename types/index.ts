import type { DataVisibilityScope, PermissionMap } from "@/lib/rbac";
import type { UserRole } from "@prisma/client";
import type { AuthMode } from "@/lib/auth-mode";
import type { OrgPermission } from "@/lib/organization/roles";

export interface StaffAccess {
  role: UserRole;
  permissions: PermissionMap;
  scope: DataVisibilityScope;
  employeeCode: string | null;
  assignedZone: string | null;
  assignedStationId: string | null;
  zones: string[];
  stationIds: string[];
  riderCode: string | null;
  /** Oversees the branch without the right to see salaries. */
  payHidden?: boolean;
}

export interface TenantSession extends StaffAccess {
  /** Set while an owner previews another role; the workspace is read-only. */
  previewLabel?: string;
  /** Set until the employee replaces the credential they were given. */
  mustChangeCredential?: boolean;
  userId: string;
  email: string;
  name: string;
  /** The sign-in this request belongs to, for listing and ending devices. */
  loginId?: string;
  /** When the password or PIN was last entered. */
  authAt?: number;
  authMode: AuthMode;
  restaurantId: string | null;
  restaurantSlug: string | null;
  restaurantName: string | null;
  /** The organization this branch belongs to. Missing until the organization tables exist. */
  organizationId?: string | null;
  organizationName?: string | null;
  branchKind?: "BRANCH" | "WAREHOUSE";
  /** What this person may do across branches. */
  org?: OrgPermission[];
  /** Auditors see everything their role allows and change nothing. */
  readOnly?: boolean;
  /** Name of an organization role, shown instead of the base role. */
  roleLabel?: string;
  landing?: string;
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
    openingTime: string | null;
    closingTime: string | null;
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
  live: {
    alerts: { pendingApproval: number; ready: number };
    /** Today's orders, indexed by hour of day in the restaurant's time zone. */
    hourlyOrders: number[];
    bookings: {
      today: number;
      waitlist: number;
      upcoming: Array<{
        id: string;
        guestName: string;
        partySize: number;
        reservedFor: string;
        status: "WAITING" | "CONFIRMED" | "READY" | "SEATED" | "CANCELLED";
        tableNumber: string | null;
      }>;
    };
    deliveries: { active: number; deliveredToday: number };
    reviews: { average: number | null; count30d: number };
    customers: { total: number; newToday: number };
    staffOnShift: number;
  };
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
      refundsToday: number;
      netSales: number;
      tipsToday: number;
      netCollected: number;
      byMethod: Array<{ method: string; total: number; count: number }>;
    };
  };
}
