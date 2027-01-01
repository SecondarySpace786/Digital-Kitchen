"use client";

import { loadJson } from "@/lib/realtime/load";
import { escapeHtml } from "@/lib/pos/receipt";
import { TimeAgo } from "@/components/ui/TimeAgo";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLiveData, useSyncedState } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import {
  ChefHat,
  ClipboardList,
  DollarSign,
  QrCode,
  UtensilsCrossed,
  ArrowUpRight,
  BarChart3,
  Clock,
  Flame,
  Printer,
  Receipt,
  RefreshCw,
} from "lucide-react";
import { AttentionPanel } from "@/features/complaints/Attention";
import { FloorSnapshotCard } from "@/features/dashboard/FloorSnapshotCard";
import { GuestsTeamCard } from "@/features/dashboard/GuestsTeamCard";
import { HourlyRhythmCard } from "@/features/dashboard/HourlyRhythmCard";
import { InventoryHealth } from "@/features/inventory/InventoryHealth";
import { LiveOrderAlerts } from "@/features/dashboard/LiveOrderAlerts";
import { ReservationsCard } from "@/features/dashboard/ReservationsCard";
import { WelcomeHeader } from "@/features/dashboard/WelcomeHeader";
import { getZonedParts } from "@/lib/timezone";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatCurrency } from "@/lib/utils";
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
    render: (row) => <TimeAgo date={row.createdAt} />,
  },
];

export function DashboardOverview({ data: initialData }: DashboardOverviewProps) {
  const { toast } = useToast();
  const view = useSearchParams().get("view");
  const [data, setData] = useSyncedState(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useLiveData(TOPICS.overview, async () => {
    setData(await loadJson<typeof initialData>("/api/dashboard/overview"));
  });
  const [now, setNow] = useState(() => Date.now());
  const { restaurant, metrics, recentActivity, stations, analytics, live } = data;

  const handleRefreshOverview = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refresh();
      toast({ variant: "success", title: "Dashboard refreshed" });
    } catch {
      toast({ variant: "error", title: "Could not refresh the dashboard" });
    } finally {
      setRefreshing(false);
    }
  };

  // Reservations and service periods change with the clock, not with a database write.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      void refresh().catch(() => {});
    }, 60_000);
    return () => clearInterval(timer);
  }, [refresh]);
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
          <title>Daily Z-Report — ${escapeHtml(restaurant.name)}</title>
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
          <h1>${escapeHtml(restaurant.name)}</h1>
          <div class="sub">DAILY CLOSING Z-REPORT<br />${new Date().toLocaleDateString()}</div>
          <div class="row"><span>Orders Completed</span><strong>${analytics.zReport.ordersToday}</strong></div>
          <div class="row"><span>Gross Sales (without tax)</span><strong>${formatCurrency(analytics.zReport.grossSales, restaurant.currency)}</strong></div>
          <div class="row"><span>Discounts</span><strong>-${formatCurrency(analytics.zReport.discountsToday, restaurant.currency)}</strong></div>
          <div class="row"><span>Refunds</span><strong>-${formatCurrency(analytics.zReport.refundsToday, restaurant.currency)}</strong></div>
          <div class="row total"><span>Net Sales</span><span>${formatCurrency(analytics.zReport.netSales, restaurant.currency)}</span></div>
          <div class="row"><span>Tips Collected</span><strong>${formatCurrency(analytics.zReport.tipsToday, restaurant.currency)}</strong></div>
          <div class="row total"><span>Money Received Today</span><span>${formatCurrency(analytics.zReport.netCollected, restaurant.currency)}</span></div>
          <div class="sec">Payment Breakdown</div>
          ${methodRows || `<div class="row"><span>No payments recorded today</span><span>-</span></div>`}
          <script>window.onload = () => { window.print(); }</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const zReportCard = (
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
            <span>Orders Completed</span>
            <strong className="text-zinc-900">
              <AnimatedCounter value={analytics.zReport.ordersToday} />
            </strong>
          </div>
          <div className="flex justify-between text-zinc-600">
            <span>Gross Sales (without tax)</span>
            <strong className="text-zinc-900">
              <AnimatedCounter value={formatCurrency(analytics.zReport.grossSales, restaurant.currency)} />
            </strong>
          </div>
          <div className="flex justify-between text-emerald-700">
            <span>Discounts</span>
            <strong>
              -
              <AnimatedCounter value={formatCurrency(analytics.zReport.discountsToday, restaurant.currency)} />
            </strong>
          </div>
          <div className="flex justify-between text-emerald-700">
            <span>Refunds</span>
            <strong>
              -<AnimatedCounter value={formatCurrency(analytics.zReport.refundsToday, restaurant.currency)} />
            </strong>
          </div>
          <div className="flex justify-between border-t border-zinc-200 pt-2 font-bold text-zinc-900">
            <span>Net Sales</span>
            <strong className="text-zinc-900">
              <AnimatedCounter value={formatCurrency(analytics.zReport.netSales, restaurant.currency)} />
            </strong>
          </div>
          <div className="flex justify-between text-zinc-600">
            <span>Tips Collected</span>
            <strong className="text-zinc-900">
              <AnimatedCounter value={formatCurrency(analytics.zReport.tipsToday, restaurant.currency)} />
            </strong>
          </div>
          <div className="flex justify-between border-t border-zinc-200 pt-2 text-sm font-bold text-zinc-900">
            <span>Money Received Today</span>
            <span className="text-emerald-700">
              <AnimatedCounter value={formatCurrency(analytics.zReport.netCollected, restaurant.currency)} />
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
  );

  if (view === "z-report") return <div className="max-w-xl">{zReportCard}</div>;

  return (
    <div className="space-y-6">
      <AttentionPanel />
      <WelcomeHeader
        restaurantName={restaurant.name}
        timeZone={restaurant.timezone}
        now={now}
        actions={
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
              href="/dashboard/kitchen?tab=stations"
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
        }
      />

      <LiveOrderAlerts {...live.alerts} />

      {/* KPI Metrics Grid */}
      <section className="motion-stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
              {analytics.revenue7Days.map((day, index) => {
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
                        className="motion-bar w-full max-w-[32px] rounded-md bg-gradient-to-t from-amber-600 to-amber-400"
                        style={{ height: `${day.revenue > 0 ? heightPct : 6}%`, "--i": index } as React.CSSProperties}
                      />
                    </div>
                    <span className="motion-fade-in text-[10px] font-medium text-zinc-600">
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

        {zReportCard}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-12">
        <FloorSnapshotCard
          className="lg:col-span-2 xl:col-span-5"
          tables={data.tablesPreview}
        />
        <HourlyRhythmCard
          className="xl:col-span-4"
          hourlyOrders={live.hourlyOrders}
          openingTime={restaurant.openingTime}
          closingTime={restaurant.closingTime}
          currentHour={getZonedParts(new Date(now), restaurant.timezone).hour}
        />
        <ReservationsCard
          className="xl:col-span-3"
          bookings={live.bookings}
          timeZone={restaurant.timezone}
        />
      </section>

      {/* Main Split Grid */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left 2 cols: Recent Staff Activity */}
        <div className="min-w-0 space-y-3 lg:col-span-2">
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

        {/* Right col: Guests & Team + Kitchen Stations */}
        <div className="space-y-6">
          <GuestsTeamCard live={live} />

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
        </div>
      </section>

      <InventoryHealth currency={restaurant.currency} />
    </div>
  );
}
