"use client";

import React from "react";
import Link from "next/link";
import {
  BellRing,
  ChefHat,
  ClipboardList,
  DollarSign,
  QrCode,
  Users,
  UtensilsCrossed,
  ArrowUpRight,
  CheckCircle2,
  Circle,
} from "lucide-react";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Badge } from "@/components/ui/Badge";
import { formatCurrency, formatRelativeTime } from "@/lib/utils";
import type { DashboardOverviewData } from "@/types";

interface DashboardOverviewProps {
  data: DashboardOverviewData;
}

type ActivityRow = DashboardOverviewData["recentActivity"][number];

const activityColumns: DataTableColumn<ActivityRow>[] = [
  {
    key: "action",
    header: "Activity",
    render: (row) => (
      <div>
        <p className="font-medium text-zinc-900">{row.action}</p>
        <p className="text-xs text-zinc-500">{row.entityType}</p>
      </div>
    ),
  },
  {
    key: "user",
    header: "Staff Member",
    render: (row) => (
      <div className="flex items-center gap-2">
        <span className="text-zinc-800">{row.userName}</span>
        <Badge variant="neutral" className="font-mono text-[10px]">
          {row.userRole}
        </Badge>
      </div>
    ),
  },
  {
    key: "time",
    header: "When",
    className: "text-right whitespace-nowrap text-xs text-zinc-500",
    render: (row) => formatRelativeTime(row.createdAt),
  },
];

export function DashboardOverview({ data }: DashboardOverviewProps) {
  const { restaurant, metrics, recentActivity, stations } = data;

  const setupSteps = [
    {
      label: `Configure Guest Wi-Fi (${
        restaurant.wifiSsid ? restaurant.wifiSsid : "Not set"
      })`,
      done: Boolean(restaurant.wifiSsid),
      href: "/dashboard/settings",
    },
    {
      label: `Kitchen stations configured (${metrics.kitchenStationsCount} active)`,
      done: metrics.kitchenStationsCount > 0,
      href: "/dashboard/kitchen",
    },
    {
      label: `Dining tables & QR codes (${metrics.totalTables} active)`,
      done: metrics.totalTables > 0,
      href: "/dashboard/tables",
    },
    {
      label: `Menu catalog (${metrics.menuItemsCount} dishes)`,
      done: metrics.menuItemsCount > 0,
      href: "/dashboard/menu",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Workspace banner */}
      <section className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-zinc-900">
              {restaurant.name}
            </h2>
            <Badge variant="success">{restaurant.subscriptionStatus}</Badge>
            <Badge variant="neutral" className="font-mono">
              {restaurant.subscriptionTier}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Tenant URL:{" "}
            <span className="font-mono font-medium text-zinc-800">
              /r/{restaurant.slug}
            </span>{" "}
            · Currency: {restaurant.currency} · Timezone: {restaurant.timezone}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/kitchen"
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 transition-colors"
          >
            Kitchen Stations
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/dashboard/settings"
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
          >
            Workspace Settings
          </Link>
        </div>
      </section>

      {/* KPI Metrics Grid */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardCard
          title="Tables Occupied"
          value={`${metrics.occupiedTables} / ${metrics.totalTables}`}
          subtitle={
            metrics.totalTables === 0
              ? "Add tables in Tables manager"
              : "Live floor occupancy"
          }
          icon={<QrCode className="h-5 w-5" />}
        />
        <DashboardCard
          title="Active Orders"
          value={metrics.activeOrdersCount}
          subtitle={`${metrics.openRequestsCount} open waiter call(s)`}
          icon={<ClipboardList className="h-5 w-5" />}
        />
        <DashboardCard
          title="Menu Items"
          value={metrics.menuItemsCount}
          subtitle={`${metrics.kitchenStationsCount} kitchen station(s)`}
          icon={<UtensilsCrossed className="h-5 w-5" />}
        />
        <DashboardCard
          title="Today's Revenue"
          value={formatCurrency(metrics.todayRevenue, restaurant.currency)}
          subtitle={`${metrics.staffCount} active staff member(s)`}
          icon={<DollarSign className="h-5 w-5" />}
        />
      </section>

      {/* Main Split Grid */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 cols: Recent Staff Activity */}
        <div className="space-y-3 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-600">
              Recent Staff & Workspace Activity
            </h3>
            <span className="text-xs text-zinc-500">Live PostgreSQL log</span>
          </div>
          <DataTable
            columns={activityColumns}
            data={recentActivity}
            keyExtractor={(row) => row.id}
            emptyTitle="No activity logged yet"
            emptyDescription="Staff logins, order approvals, and workspace changes will appear here."
          />
        </div>

        {/* Right col: Setup Checklist + Kitchen Stations */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900">
                Onboarding Checklist
              </h3>
              <Users className="h-4 w-4 text-zinc-400" />
            </div>
            <ul className="mt-4 space-y-3">
              {setupSteps.map((step) => (
                <li key={step.label}>
                  <Link
                    href={step.href}
                    className="flex items-start gap-2.5 rounded-xl p-2 -mx-2 hover:bg-zinc-50 transition-colors"
                  >
                    {step.done ? (
                      <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="h-4.5 w-4.5 text-zinc-300 shrink-0 mt-0.5" />
                    )}
                    <span
                      className={
                        step.done
                          ? "text-xs font-medium text-zinc-800"
                          : "text-xs text-zinc-500"
                      }
                    >
                      {step.label}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900">
                Kitchen Stations
              </h3>
              <ChefHat className="h-4 w-4 text-amber-600" />
            </div>
            {stations.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500">
                No kitchen stations configured yet.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {stations.map((station) => (
                  <li
                    key={station.id}
                    className="flex items-center justify-between rounded-xl border border-zinc-100 bg-zinc-50/70 px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: station.color }}
                      />
                      <span className="text-xs font-semibold text-zinc-800">
                        {station.name}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {station.code}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 text-xs text-amber-900">
            <div className="flex items-center gap-2 font-semibold">
              <BellRing className="h-4 w-4 text-amber-700" />
              All Restaurant Modules Active
            </div>
            <p className="mt-1 text-amber-800/90 leading-relaxed">
              Manage Menu &amp; Combos, Kitchen Stations, Tables &amp; QR Codes,
              Live Orders, Floor Map, Payments, Staff Roles, and Wi-Fi Settings
              directly from the sidebar.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
