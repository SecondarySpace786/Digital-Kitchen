"use client";

import React from "react";
import { Building2, CheckCircle2, ClipboardList, Users } from "lucide-react";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Badge } from "@/components/ui/Badge";
import { useLiveRouterRefresh } from "@/components/realtime/hooks";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { TOPICS } from "@/lib/realtime/topics";

interface TenantRow {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  currency: string;
  subscriptionTier: string;
  subscriptionStatus: string;
  isActive: boolean;
  staffCount: number;
  tableCount: number;
  orderCount: number;
}

interface AdminOverviewProps {
  metrics: {
    totalRestaurants: number;
    activeRestaurants: number;
    totalUsers: number;
    totalOrders: number;
  };
  restaurants: TenantRow[];
}

const tenantColumns: DataTableColumn<TenantRow>[] = [
  {
    key: "name",
    header: "Restaurant",
    render: (row) => (
      <div>
        <p className="font-semibold text-zinc-900">{row.name}</p>
        <p className="font-mono text-xs text-zinc-500">/r/{row.slug}</p>
      </div>
    ),
  },
  {
    key: "plan",
    header: "Plan",
    render: (row) => (
      <div className="flex items-center gap-1.5">
        <Badge variant="neutral" className="font-mono">
          {row.subscriptionTier}
        </Badge>
        <Badge variant={row.isActive ? "success" : "danger"}>
          {row.subscriptionStatus}
        </Badge>
      </div>
    ),
  },
  {
    key: "usage",
    header: "Usage",
    render: (row) => (
      <span className="text-xs text-zinc-600 tabular-nums">
        {row.staffCount} staff · {row.tableCount} tables · {row.orderCount} orders
      </span>
    ),
  },
  {
    key: "currency",
    header: "Currency",
    className: "font-mono text-xs",
    render: (row) => row.currency,
  },
];

export function AdminOverview({ metrics, restaurants }: AdminOverviewProps) {
  const { refresh, refreshing } = useLiveRouterRefresh(TOPICS.admin);

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <RefreshButton onRefresh={refresh} busy={refreshing} />
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardCard
          title="Total Restaurants"
          value={metrics.totalRestaurants}
          icon={<Building2 className="h-5 w-5" />}
        />
        <DashboardCard
          title="Active Workspaces"
          value={metrics.activeRestaurants}
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
        <DashboardCard
          title="Platform Users"
          value={metrics.totalUsers}
          icon={<Users className="h-5 w-5" />}
        />
        <DashboardCard
          title="Total Orders"
          value={metrics.totalOrders}
          icon={<ClipboardList className="h-5 w-5" />}
        />
      </section>

      <section id="tenants" className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-600">
          Registered Restaurant Tenants
        </h2>
        <DataTable
          columns={tenantColumns}
          data={restaurants}
          keyExtractor={(row) => row.id}
          emptyTitle="No restaurants registered yet"
          emptyDescription="Newly registered restaurant tenants will appear here."
        />
      </section>
    </div>
  );
}
