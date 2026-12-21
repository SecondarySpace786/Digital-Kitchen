"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  ClipboardList,
  Gauge,
  Map as MapIcon,
  Printer,
  Receipt,
  RefreshCw,
  History,
  Wallet,
} from "lucide-react";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { TrendAreaChart } from "@/components/charts/TrendAreaChart";
import { HourlyBars } from "@/components/charts/HourlyBars";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatCurrency, formatRelativeTime } from "@/lib/utils";
import type { DashboardOverviewData } from "@/types";
import {
  buildZReportHtml,
  greetingForHour,
  percentChange,
  serviceLabelForHour,
} from "@/features/dashboard/zReport";
import {
  FloorSnapshotPanel,
  GuestPulsePanel,
  ReservationsPanel,
  ServicePipelinePanel,
  SetupChecklist,
  TopDishesPanel,
} from "@/features/dashboard/OverviewPanels";

interface DashboardOverviewProps {
  data: DashboardOverviewData;
}

type ActivityRow = DashboardOverviewData["recentActivity"][number];

const LIVE_REFRESH_MS = 8000;

const activityColumns: DataTableColumn<ActivityRow>[] = [
  {
    key: "action",
    header: "Activity",
    render: (row) => (
      <div className="min-w-0">
        <p className="line-clamp-2 text-[13px] leading-snug font-medium text-zinc-900">
          {row.action}
        </p>
        <p className="text-[11px] text-zinc-500">{row.entityType}</p>
      </div>
    ),
  },
  {
    key: "user",
    header: "By",
    render: (row) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[13px] text-zinc-800">{row.userName}</span>
        <Badge variant="neutral" size="sm">
          {row.userRole.charAt(0) + row.userRole.slice(1).toLowerCase()}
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
  const router = useRouter();
  const { toast } = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const { restaurant, metrics, recentActivity, analytics, live, tablesPreview } = data;
  const money = (value: number) => formatCurrency(value, restaurant.currency);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
      if (document.visibilityState === "visible") router.refresh();
    }, LIVE_REFRESH_MS);
    const onLiveSync = () => router.refresh();
    window.addEventListener("tableos-live-sync", onLiveSync);
    return () => {
      clearInterval(timer);
      window.removeEventListener("tableos-live-sync", onLiveSync);
    };
  }, [router]);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    router.refresh();
    await new Promise((r) => setTimeout(r, 400));
    setRefreshing(false);
    setNow(Date.now());
    toast({ variant: "success", title: "Dashboard refreshed" });
  };

  const handlePrintZReport = () => {
    const win = window.open("", "_blank", "width=420,height=640");
    if (!win) return;
    win.document.write(buildZReportHtml(restaurant, analytics.zReport));
    win.document.close();
  };

  const hour = new Date(now).getHours();
  const days = analytics.revenue7Days;
  const yesterdayRevenue = days.length >= 2 ? days[days.length - 2].revenue : 0;
  const revenueDelta = percentChange(metrics.todayRevenue, yesterdayRevenue);
  const occupancy =
    metrics.totalTables === 0
      ? 0
      : Math.round((metrics.occupiedTables / metrics.totalTables) * 100);
  const avgOrderValue =
    analytics.zReport.ordersToday === 0
      ? 0
      : analytics.zReport.grossSales / analytics.zReport.ordersToday;
  const weekRevenue = days.reduce((sum, d) => sum + d.revenue, 0);
  const weekOrders = days.reduce((sum, d) => sum + d.orders, 0);

  const alerts = useMemo(() => {
    const list: Array<{ id: string; text: string; href: string; tone: "amber" | "rose" }> = [];
    if (live.ordersByStatus.PENDING_APPROVAL > 0) {
      const n = live.ordersByStatus.PENDING_APPROVAL;
      list.push({
        id: "approve",
        text: `${n} order${n === 1 ? "" : "s"} waiting for approval`,
        href: "/dashboard/orders",
        tone: "amber",
      });
    }
    if (metrics.openRequestsCount > 0) {
      const n = metrics.openRequestsCount;
      list.push({
        id: "requests",
        text: `${n} table request${n === 1 ? "" : "s"} open`,
        href: "/dashboard/floor-map",
        tone: "rose",
      });
    }
    if (live.ordersByStatus.READY > 0) {
      const n = live.ordersByStatus.READY;
      list.push({
        id: "ready",
        text: `${n} order${n === 1 ? "" : "s"} ready at the pass`,
        href: "/dashboard/orders",
        tone: "amber",
      });
    }
    return list;
  }, [live.ordersByStatus, metrics.openRequestsCount]);

  const setupSteps = [
    { label: "Add guest Wi-Fi details", done: Boolean(restaurant.wifiSsid), href: "/dashboard/settings" },
    { label: "Set up kitchen stations", done: metrics.kitchenStationsCount > 0, href: "/dashboard/kitchen" },
    { label: "Create tables and QR codes", done: metrics.totalTables > 0, href: "/dashboard/tables" },
    { label: "Build your menu", done: metrics.menuItemsCount > 0, href: "/dashboard/menu" },
  ];
  const setupComplete = setupSteps.every((s) => s.done);

  return (
    <div className="space-y-6">
      <PageHeader
        meta={
          <span className="inline-flex items-center gap-2" suppressHydrationWarning>
            <span className="relative flex h-2 w-2">
              <span className="absolute inset-0 rounded-full bg-emerald-500 animate-live-ping" />
              <span className="relative h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            {new Date(now).toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
            <span className="text-zinc-300">/</span>
            {serviceLabelForHour(hour)}
          </span>
        }
        title={
          <span suppressHydrationWarning>
            {greetingForHour(hour)}, {restaurant.name}
          </span>
        }
        description="Here is how service is running. Figures refresh on their own every few seconds."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              aria-label="Refresh dashboard"
              leftIcon={<RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />}
            >
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrintZReport}
              leftIcon={<Printer className="h-3.5 w-3.5" />}
            >
              Z-report
            </Button>
            <Link
              href="/dashboard/floor-map"
              className={buttonClasses({ variant: "primary", size: "sm" })}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Open floor map
            </Link>
          </>
        }
      />

      {alerts.length > 0 && (
        <div className="flex flex-wrap gap-2" role="status">
          {alerts.map((alert) => (
            <Link
              key={alert.id}
              href={alert.href}
              className={cn(
                "group inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                alert.tone === "rose"
                  ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                  : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
              )}
            >
              {alert.tone === "rose" ? (
                <BellRing className="h-3.5 w-3.5" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5" />
              )}
              {alert.text}
              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      )}

      {/* KPIs */}
      <section aria-label="Key figures" className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <DashboardCard
          title="Revenue today"
          value={<AnimatedNumber value={metrics.todayRevenue} format={money} />}
          trend={
            revenueDelta === null
              ? undefined
              : {
                  label: `${revenueDelta > 0 ? "+" : ""}${revenueDelta}% vs yesterday`,
                  tone: revenueDelta > 0 ? "positive" : revenueDelta < 0 ? "negative" : "neutral",
                }
          }
          sparkline={days.length > 1 ? days.map((d) => d.revenue) : undefined}
          icon={<Wallet />}
        />
        <DashboardCard
          title="Orders today"
          value={<AnimatedNumber value={analytics.zReport.ordersToday} />}
          subtitle={
            analytics.zReport.ordersToday > 0
              ? `${money(avgOrderValue)} average ticket`
              : "No orders yet today"
          }
          icon={<Receipt />}
        />
        <DashboardCard
          title="Tables seated"
          value={
            <>
              <AnimatedNumber value={metrics.occupiedTables} />
              <span className="text-base font-medium text-zinc-400"> / {metrics.totalTables}</span>
            </>
          }
          subtitle={`${occupancy}% occupancy · ${metrics.openRequestsCount} open request${metrics.openRequestsCount === 1 ? "" : "s"}`}
          icon={<Gauge />}
        />
        <DashboardCard
          title="Kitchen speed"
          value={live.avgTicketMinutes !== null ? `${live.avgTicketMinutes}m` : "—"}
          subtitle={
            live.avgTicketMinutes !== null
              ? "Average order-to-ready time today"
              : "Shows once dishes are marked ready"
          }
          icon={<ClipboardList />}
        />
      </section>

      {/* Revenue + pipeline */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Panel
          className="xl:col-span-7"
          title="Revenue, last 7 days"
          description={`${money(weekRevenue)} from ${weekOrders} orders · busiest ${analytics.peakHourLabel}`}
        >
          {days.length === 0 || weekRevenue === 0 ? (
            <div className="flex h-[220px] flex-col items-center justify-center rounded-xl bg-dot-grid text-center">
              <p className="text-sm font-medium text-zinc-700">No revenue recorded this week</p>
              <p className="mt-1 text-xs text-zinc-500">The trend draws itself as payments come in.</p>
            </div>
          ) : (
            <TrendAreaChart
              ariaLabel="Daily revenue for the last seven days"
              points={days.map((d) => ({
                label: d.dateLabel,
                value: d.revenue,
                detail: `${d.orders} order${d.orders === 1 ? "" : "s"}`,
              }))}
              formatValue={money}
              height={220}
            />
          )}
        </Panel>
        <ServicePipelinePanel
          className="xl:col-span-5"
          live={live}
          currency={restaurant.currency}
          now={now}
        />
      </section>

      {/* Floor, rhythm, reservations */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-12">
        <FloorSnapshotPanel
          className="lg:col-span-2 xl:col-span-5"
          tables={tablesPreview}
          counts={live.tableStatusCounts}
          totalTables={metrics.totalTables}
        />
        <Panel
          className="xl:col-span-4"
          title="Today's rhythm"
          description="Orders placed per hour"
        >
          <HourlyBars values={analytics.hourlyOrdersToday} currentHour={hour} />
        </Panel>
        <ReservationsPanel className="xl:col-span-3" bookings={live.bookings} now={now} />
      </section>

      {/* Menu, guests, closing */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <TopDishesPanel dishes={analytics.topDishes} currency={restaurant.currency} />
        </div>
        <div className="xl:col-span-3">
          <GuestPulsePanel live={live} />
        </div>
        <Panel
          className="lg:col-span-2 xl:col-span-4"
          title="Today's takings"
          description="Running Z-report"
          actions={
            <Button size="xs" variant="ghost" onClick={handlePrintZReport} leftIcon={<Printer className="h-3.5 w-3.5" />}>
              Print
            </Button>
          }
        >
          <dl className="space-y-2 text-[13px]">
            {[
              ["Gross sales", money(analytics.zReport.grossSales)],
              ["Loyalty discounts", `−${money(analytics.zReport.discountsToday)}`],
              ["Tips", money(analytics.zReport.tipsToday)],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between">
                <dt className="text-zinc-500">{label}</dt>
                <dd className="font-medium text-zinc-900 tabular">{value}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between border-t border-zinc-100 pt-2.5">
              <dt className="font-medium text-zinc-900">Net collected</dt>
              <dd className="text-lg font-semibold text-zinc-900 tabular">
                {money(analytics.zReport.netCollected)}
              </dd>
            </div>
          </dl>
          {analytics.zReport.byMethod.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-1.5">
              {analytics.zReport.byMethod.map((m) => (
                <li
                  key={m.method}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs text-zinc-600"
                >
                  {m.method.replaceAll("_", " ").toLowerCase()} ·{" "}
                  <span className="font-semibold text-zinc-900 tabular">{money(m.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </section>

      {/* Activity + setup */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Panel
          className={setupComplete ? "xl:col-span-12" : "xl:col-span-8"}
          title="Recent activity"
          description="What your team changed, newest first"
          icon={<History className="h-4 w-4" />}
          flush
        >
          <DataTable
            bare
            columns={activityColumns}
            data={recentActivity}
            keyExtractor={(row) => row.id}
            emptyTitle="Nothing logged yet"
            emptyDescription="Sign-ins, order approvals and menu changes will be listed here."
          />
        </Panel>
        {!setupComplete && (
          <div className="xl:col-span-4">
            <SetupChecklist steps={setupSteps} />
          </div>
        )}
      </section>
    </div>
  );
}
