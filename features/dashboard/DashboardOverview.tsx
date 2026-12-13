"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BellRing,
  ChefHat,
  ClipboardList,
  DollarSign,
  QrCode,
  Users,
  UtensilsCrossed,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  Printer,
  Receipt,
  RefreshCw,
} from "lucide-react";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatCurrency, formatRelativeTime } from "@/lib/utils";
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
      <div className="min-w-0">
        <p className="text-xs font-medium text-zinc-900 leading-snug line-clamp-2">
          {row.action}
        </p>
        <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-400">
          {row.entityType}
        </p>
      </div>
    ),
  },
  {
    key: "user",
    header: "Staff Member",
    render: (row) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-medium text-zinc-800">{row.userName}</span>
        <Badge variant="neutral" className="font-mono text-[9px] px-1.5 py-0">
          {row.userRole}
        </Badge>
      </div>
    ),
  },
  {
    key: "time",
    header: "When",
    className: "text-right whitespace-nowrap text-[11px] text-zinc-500",
    render: (row) => formatRelativeTime(row.createdAt),
  },
];

export function DashboardOverview({ data }: DashboardOverviewProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const { restaurant, metrics, recentActivity, stations, analytics } = data;

  const handleRefreshOverview = async () => {
    if (refreshing) return;
    setRefreshing(true);
    router.refresh();
    await new Promise((r) => setTimeout(r, 400));
    setRefreshing(false);
    toast({ variant: "success", title: "Dashboard refreshed" });
  };

  useEffect(() => {
    const timer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      router.refresh();
    }, 2500);
    const onLiveSync = () => router.refresh();
    window.addEventListener("tableos-live-sync", onLiveSync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("tableos-live-sync", onLiveSync);
    };
  }, [router]);
  const maxDayRevenue = Math.max(
    1,
    ...analytics.revenue7Days.map((d) => d.revenue)
  );

  const handlePrintZReport = () => {
    const win = window.open("", "_blank", "width=420,height=640");
    if (!win) return;
    const methodRows = analytics.zReport.byMethod
      .map(
        (m) =>
          `<div class="row"><span>${m.method.replaceAll("_", " ")} (${m.count})</span><strong>${formatCurrency(m.total, restaurant.currency)}</strong></div>`
      )
      .join("");
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Daily Z-Report — ${restaurant.name}</title>
          <style>
            body { font-family: ui-monospace, monospace; padding:24px; color:#18181b; max-width:340px; margin:0 auto; }
            h1 { margin:0; font-size:16px; text-align:center; }
            .sub { text-align:center; font-size:11px; color:#52525b; margin:4px 0 14px; border-bottom:1px dashed #a1a1aa; padding-bottom:10px; }
            .row { display:flex; justify-content:space-between; font-size:12px; margin:6px 0; }
            .total { border-top:1px dashed #a1a1aa; margin-top:10px; padding-top:8px; font-size:14px; font-weight:700; }
            .sec { margin-top:14px; border-top:1px dashed #a1a1aa; padding-top:8px; font-size:11px; font-weight:700; text-transform:uppercase; }
          </style>
        </head>
        <body>
          <h1>${restaurant.name}</h1>
          <div class="sub">DAILY CLOSING Z-REPORT<br />${new Date().toLocaleDateString()}</div>
          <div class="row"><span>Orders Today</span><strong>${analytics.zReport.ordersToday}</strong></div>
          <div class="row"><span>Gross Sales</span><strong>${formatCurrency(analytics.zReport.grossSales, restaurant.currency)}</strong></div>
          <div class="row"><span>Loyalty Discounts</span><strong>-${formatCurrency(analytics.zReport.discountsToday, restaurant.currency)}</strong></div>
          <div class="row"><span>Tips Collected</span><strong>${formatCurrency(analytics.zReport.tipsToday, restaurant.currency)}</strong></div>
          <div class="row total"><span>Net Collected</span><span>${formatCurrency(analytics.zReport.netCollected, restaurant.currency)}</span></div>
          <div class="sec">Payment Breakdown</div>
          ${methodRows || `<div class="row"><span>No payments recorded today</span><span>-</span></div>`}
          <script>window.onload = () => { window.print(); }</script>
        </body>
      </html>
    `);
    win.document.close();
  };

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
      <section className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          {restaurant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={restaurant.logoUrl}
              alt={restaurant.name}
              className="h-10 w-10 shrink-0 rounded-xl border border-zinc-200 object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-amber-400">
              <UtensilsCrossed className="h-4.5 w-4.5" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h2 className="truncate text-base sm:text-lg font-bold text-zinc-900">
                {restaurant.name}
              </h2>
              <Badge variant="success">{restaurant.subscriptionStatus}</Badge>
              <Badge variant="neutral" className="font-mono">
                {restaurant.subscriptionTier}
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-[11px] sm:text-xs text-zinc-500">
              Tenant URL:{" "}
              <span className="font-mono font-medium text-zinc-800">
                /r/{restaurant.slug}
              </span>{" "}
              · {restaurant.currency} · {restaurant.timezone}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-2 shrink-0">
          <Button
            size="sm"
            variant="outline"
            disabled={refreshing}
            onClick={() => void handleRefreshOverview()}
            className="h-9 justify-center px-2.5 text-[11px] sm:text-xs"
            leftIcon={
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
            }
          >
            {refreshing ? "..." : "Refresh"}
          </Button>
          <Link
            href="/dashboard/kitchen"
            className="inline-flex h-9 items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-semibold text-zinc-800 hover:bg-zinc-50 whitespace-nowrap transition-colors"
          >
            <span className="sm:hidden">Stations</span>
            <span className="hidden sm:inline">Kitchen Stations</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
          </Link>
          <Link
            href="/dashboard/settings"
            className="inline-flex h-9 items-center justify-center gap-1 rounded-xl bg-zinc-900 px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-zinc-800 whitespace-nowrap transition-colors"
          >
            <span className="sm:hidden">Settings</span>
            <span className="hidden sm:inline">Workspace Settings</span>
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

      {/* Analytics & Daily Closing Z-Report */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 7-Day Revenue + Top Dishes */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs lg:col-span-2 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
                <BarChart3 className="h-4 w-4 text-amber-600" />
                7-Day Revenue &amp; Rush Insights
              </h3>
              <p className="text-xs text-zinc-500">
                Daily collected payments and peak order hours
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-900">
              <Clock className="h-3.5 w-3.5 text-amber-600" />
              Peak: {analytics.peakHourLabel}
            </span>
          </div>

          {analytics.revenue7Days.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-500">
              Revenue chart will appear once orders &amp; payments are recorded.
            </p>
          ) : (
            <div className="grid grid-cols-7 items-end gap-2 pt-2">
              {analytics.revenue7Days.map((day) => {
                const heightPct = Math.max(
                  8,
                  Math.round((day.revenue / maxDayRevenue) * 100)
                );
                return (
                  <div
                    key={day.dateLabel}
                    className="flex flex-col items-center gap-1.5"
                    title={`${day.dateLabel}: ${formatCurrency(day.revenue, restaurant.currency)} (${day.orders} orders)`}
                  >
                    <span className="text-[10px] font-semibold text-zinc-500">
                      {day.orders > 0 ? `${day.orders}x` : ""}
                    </span>
                    <div className="flex h-28 w-full items-end justify-center rounded-lg bg-zinc-50 p-1">
                      <div
                        className="w-full max-w-[32px] rounded-md bg-gradient-to-t from-amber-600 to-amber-400 transition-all"
                        style={{ height: `${day.revenue > 0 ? heightPct : 6}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-medium text-zinc-600">
                      {day.dateLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Top 5 Best-Selling Dishes */}
          <div className="border-t border-zinc-100 pt-4">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-500">
              <Flame className="h-3.5 w-3.5 text-rose-500" />
              Top Best-Selling Dishes (7 Days)
            </h4>
            {analytics.topDishes.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-500">
                No dish sales recorded in the last 7 days.
              </p>
            ) : (
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {analytics.topDishes.map((dish, idx) => (
                  <div
                    key={dish.name}
                    className="flex items-center justify-between rounded-xl border border-zinc-100 bg-zinc-50/70 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-[10px] font-bold text-amber-400">
                        {idx + 1}
                      </span>
                      <span className="truncate font-semibold text-zinc-800">
                        {dish.name}
                      </span>
                    </div>
                    <span className="shrink-0 font-bold text-zinc-900">
                      {dish.quantity} sold ·{" "}
                      {formatCurrency(dish.revenue, restaurant.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Daily Closing Z-Report */}
        <div className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
                  <Receipt className="h-4 w-4 text-emerald-600" />
                  Daily Z-Report
                </h3>
                <p className="text-xs text-zinc-500">Today&apos;s closing summary</p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={handlePrintZReport}
                leftIcon={<Printer className="h-3.5 w-3.5" />}
              >
                Print
              </Button>
            </div>

            <div className="space-y-2 rounded-xl border border-zinc-100 bg-zinc-50/80 p-3.5 text-xs">
              <div className="flex justify-between text-zinc-600">
                <span>Orders Today</span>
                <strong className="text-zinc-900">
                  {analytics.zReport.ordersToday}
                </strong>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Gross Sales</span>
                <strong className="text-zinc-900">
                  {formatCurrency(
                    analytics.zReport.grossSales,
                    restaurant.currency
                  )}
                </strong>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Loyalty Discounts</span>
                <strong>
                  -
                  {formatCurrency(
                    analytics.zReport.discountsToday,
                    restaurant.currency
                  )}
                </strong>
              </div>
              <div className="flex justify-between text-zinc-600">
                <span>Tips Collected</span>
                <strong className="text-zinc-900">
                  {formatCurrency(
                    analytics.zReport.tipsToday,
                    restaurant.currency
                  )}
                </strong>
              </div>
              <div className="flex justify-between border-t border-zinc-200 pt-2 text-sm font-bold text-zinc-900">
                <span>Net Collected</span>
                <span className="text-emerald-700">
                  {formatCurrency(
                    analytics.zReport.netCollected,
                    restaurant.currency
                  )}
                </span>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                By Payment Method
              </p>
              {analytics.zReport.byMethod.length === 0 ? (
                <p className="text-xs text-zinc-400">No payments today yet.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {analytics.zReport.byMethod.map((m) => (
                    <div
                      key={m.method}
                      className="flex items-center justify-between rounded-lg bg-zinc-50 px-2.5 py-1.5"
                    >
                      <span className="font-medium text-zinc-700">
                        {m.method.replaceAll("_", " ")} ({m.count})
                      </span>
                      <span className="font-bold text-zinc-900">
                        {formatCurrency(m.total, restaurant.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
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
