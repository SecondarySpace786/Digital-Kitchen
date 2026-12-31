"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Calculator,
  Download,
  FileSpreadsheet,
  Flame,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatCurrency } from "@/lib/utils";
import {
  calculateBreakEven,
  sanitizeCsvCell,
  simulateDishPrice,
  type PeriodComparison,
  type SalesSummaryMetrics,
} from "@/lib/analytics/metrics";
import type { MenuEngineeringItem } from "@/lib/analytics/menu-engineering";
import type { ForecastReport } from "@/lib/analytics/forecasting";
import type { AnomalyAlert, BusinessHealthResult, BusinessTarget } from "@/lib/analytics/health";

type BiTab =
  | "executive"
  | "sales"
  | "profit"
  | "menu"
  | "forecast"
  | "health"
  | "reports";

const TABS: Array<{ id: BiTab; label: string }> = [
  { id: "executive", label: "Executive Dashboard" },
  { id: "sales", label: "Sales & Peak Hours" },
  { id: "profit", label: "Profit & Break-Even" },
  { id: "menu", label: "Menu & Price Simulator" },
  { id: "forecast", label: "Forecasting" },
  { id: "health", label: "Health & Targets" },
  { id: "reports", label: "Custom Reports" },
];

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface AnalyticsPayload {
  generatedAt: string;
  restaurantName: string;
  currency: string;
  days: number;
  kpis: SalesSummaryMetrics;
  comparisons: {
    netSales: PeriodComparison;
    orders: PeriodComparison;
  };
  extra: {
    cancellationRate: number;
    discountRate: number;
    avgRating: number;
    reviewsCount: number;
    repeatRate: number;
    customersTotal: number;
    customersReturning: number;
    openComplaints: number;
    deliveriesCount: number;
  };
  channels: Array<{ channel: string; orders: number; sales: number }>;
  dailySeries: Array<{ date: string; orders: number; revenue: number }>;
  heatmap: number[][];
  menuEngineering: {
    items: MenuEngineeringItem[];
    avgPopularityShare: number;
    weightedAvgContribution: number | null;
  };
  forecast: ForecastReport;
  health: BusinessHealthResult;
  anomalies: AnomalyAlert[];
  targets: Array<
    BusinessTarget & {
      evaluation: {
        actualValue: number;
        progressPercent: number;
        remainingAmount: number;
        requiredDailyAverage: number | null;
        status: string;
      };
    }
  >;
  savedReports: Array<{
    id: string;
    name: string;
    reportType: string;
    metric: string;
    dimension: string;
    createdAt: string;
  }>;
}

export function BusinessIntelligenceHub() {
  const { toast } = useToast();
  const [tab, setTab] = useState<BiTab>("executive");
  const [days, setDays] = useState(30);
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  // Break-even simulator state
  const [beFixed, setBeFixed] = useState("300000");
  const [bePrice, setBePrice] = useState("1000");
  const [beVar, setBeVar] = useState("550");
  const [beTarget, setBeTarget] = useState("200000");

  // Price simulator state
  const [simPrice, setSimPrice] = useState("1200");
  const [simNewPrice, setSimNewPrice] = useState("1350");
  const [simCost, setSimCost] = useState("550");
  const [simQty, setSimQty] = useState("100");
  const [simDemandDelta, setSimDemandDelta] = useState("0");

  // Target form state
  const [targetName, setTargetName] = useState("");
  const [targetValue, setTargetValue] = useState("1000000");
  const [targetMetric, setTargetMetric] = useState<BusinessTarget["metric"]>("NET_SALES");

  // Custom report builder state
  const [reportName, setReportName] = useState("");
  const [reportType, setReportType] = useState("Sales");
  const [reportMetric, setReportMetric] = useState("Net Sales");
  const [reportDim, setReportDim] = useState("Date");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/analytics?days=${days}`, { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = () => {
    if (!data) return;
    const header = ["Date", "Orders", "Net Sales"];
    const rows = data.dailySeries.map((pt) => [
      sanitizeCsvCell(pt.date),
      sanitizeCsvCell(pt.orders),
      sanitizeCsvCell(pt.revenue),
    ]);
    const csv = [header.map(sanitizeCsvCell).join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tableos-analytics-${days}d-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const addTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !targetName.trim()) return;
    const next: BusinessTarget[] = [
      ...data.targets.map(({ evaluation: _e, ...rest }) => rest),
      {
        id: `tgt_${Date.now().toString(36)}`,
        name: targetName.trim(),
        metric: targetMetric,
        targetValue: Math.max(1, Number(targetValue) || 1000),
        direction: targetMetric === "FOOD_COST_PERCENT" ? "LOWER_IS_BETTER" : "HIGHER_IS_BETTER",
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
      },
    ];
    const res = await fetch("/api/analytics", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targets: next }),
    });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not save business target" });
      return;
    }
    toast({ variant: "success", title: "Target created" });
    setTargetName("");
    await load();
  };

  const saveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !reportName.trim()) return;
    const next = [
      ...data.savedReports,
      {
        id: `rpt_${Date.now().toString(36)}`,
        name: reportName.trim(),
        reportType,
        metric: reportMetric,
        dimension: reportDim,
        createdAt: new Date().toISOString(),
      },
    ];
    const res = await fetch("/api/analytics", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ savedReports: next }),
    });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not save custom report" });
      return;
    }
    toast({ variant: "success", title: "Custom report saved" });
    setReportName("");
    await load();
  };

  const breakEven = calculateBreakEven({
    monthlyFixedCosts: Number(beFixed) || 0,
    averageSellingPrice: Number(bePrice) || 0,
    averageVariableCost: Number(beVar) || 0,
    targetProfit: Number(beTarget) || 0,
  });

  const priceSim = simulateDishPrice({
    currentPrice: Number(simPrice) || 0,
    proposedPrice: Number(simNewPrice) || 0,
    currentUnitCost: Number(simCost) || 0,
    expectedQuantity: Number(simQty) || 0,
    demandChangePercent: Number(simDemandDelta) || 0,
  });

  const maxHeat = data
    ? Math.max(1, ...data.heatmap.flatMap((row) => row))
    : 1;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Business Intelligence &amp; Analytics
          </h1>
          <p className="text-xs text-zinc-500">
            Real-time restaurant profitability, forecasting, menu engineering, business health, and custom reporting.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value={7}>Last 7 Days</option>
            <option value={14}>Last 14 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
            <option value={365}>Last 12 Months</option>
          </select>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!data}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "shrink-0 cursor-pointer rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors",
              tab === t.id
                ? "bg-zinc-900 text-white"
                : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!data ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 text-xs text-zinc-500">
          Loading business intelligence...
        </div>
      ) : (
        <>
          {/* EXECUTIVE DASHBOARD */}
          {tab === "executive" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  {
                    label: "Net Sales",
                    value: formatCurrency(data.kpis.netSales, data.currency),
                    cmp: data.comparisons.netSales,
                    icon: Wallet,
                  },
                  {
                    label: "Orders",
                    value: String(data.kpis.orderCount),
                    cmp: data.comparisons.orders,
                    icon: ShoppingBag,
                  },
                  {
                    label: "Avg Order Value",
                    value: formatCurrency(data.kpis.averageOrderValue, data.currency),
                    icon: BarChart3,
                  },
                  {
                    label: "Recorded Expenses",
                    value: formatCurrency(data.kpis.operatingExpenses ?? 0, data.currency),
                    icon: TrendingDown,
                  },
                  {
                    label: "Health Score",
                    value: data.health.overallScore !== null ? `${data.health.overallScore}/100` : "N/A",
                    icon: Activity,
                  },
                  {
                    label: "Repeat Rate",
                    value: `${data.extra.repeatRate}%`,
                    icon: Sparkles,
                  },
                ].map(({ label, value, cmp, icon: Icon }) => (
                  <div key={label} className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-zinc-500">{label}</span>
                      <Icon className="h-3.5 w-3.5 text-amber-500" />
                    </div>
                    <p className="mt-1 text-lg font-bold text-zinc-900 dark:text-zinc-100">{value}</p>
                    {cmp && cmp.percentChange !== null && (
                      <p
                        className={cn(
                          "mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold",
                          cmp.trend === "UP" ? "text-emerald-600" : cmp.trend === "DOWN" ? "text-rose-600" : "text-zinc-500"
                        )}
                      >
                        {cmp.trend === "UP" ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                        {cmp.percentChange > 0 ? `+${cmp.percentChange}%` : `${cmp.percentChange}%`} vs prev
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <h3 className="mb-3 text-sm font-bold">Sales by Order Channel</h3>
                  <div className="space-y-2">
                    {data.channels.map((ch) => {
                      const pct = data.kpis.netSales > 0 ? Math.round((ch.sales / data.kpis.netSales) * 100) : 0;
                      return (
                        <div key={ch.channel} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-semibold">{ch.channel} ({ch.orders} orders)</span>
                            <span>{formatCurrency(ch.sales, data.currency)} ({pct}%)</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                            <div className="h-full rounded-full bg-amber-500" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                    {data.channels.length === 0 && (
                      <p className="text-xs text-zinc-500">No sales recorded in this period.</p>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold">
                    <AlertTriangle className="h-4 w-4 text-amber-500" /> Operational Anomaly Signals
                  </h3>
                  {data.anomalies.length === 0 ? (
                    <p className="text-xs text-emerald-600 font-medium">
                      All monitored metrics are within configured review thresholds.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.anomalies.map((a) => (
                        <div key={a.id} className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/20">
                          <p className="font-bold text-zinc-900 dark:text-zinc-100">{a.title}</p>
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-400">{a.explanation}</p>
                          <p className="mt-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">{a.suggestedAction}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <p className="text-[10px] text-zinc-400">
                Last updated: {new Date(data.generatedAt).toLocaleString()} · Cost completeness: {data.kpis.costDataComplete ? "Complete" : "Estimated / Partial (COGS not fully linked)"}
              </p>
            </div>
          )}

          {/* SALES & PEAK HOURS */}
          {tab === "sales" && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-amber-500" />
                <h3 className="text-sm font-bold">Peak Hours Activity Heatmap (Orders)</h3>
              </div>
              <div className="overflow-x-auto">
                <div className="min-w-[640px] space-y-1">
                  <div className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-0.5 text-[9px] text-zinc-400">
                    <span />
                    {Array.from({ length: 24 }, (_, h) => (
                      <span key={h} className="text-center">{h}</span>
                    ))}
                  </div>
                  {data.heatmap.map((row, dayIdx) => (
                    <div key={WEEKDAYS[dayIdx]} className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-0.5 items-center">
                      <span className="text-[10px] font-semibold text-zinc-500">{WEEKDAYS[dayIdx]}</span>
                      {row.map((count, h) => {
                        const alpha = count === 0 ? 0.08 : Math.min(1, 0.25 + (count / maxHeat) * 0.75);
                        return (
                          <div
                            key={h}
                            title={`${WEEKDAYS[dayIdx]} ${h}:00 — ${count} orders`}
                            className="h-5 rounded-sm transition-transform hover:scale-110"
                            style={{
                              backgroundColor: count === 0 ? "rgb(161 161 170 / 0.14)" : `rgba(217, 119, 6, ${alpha})`,
                            }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* PROFIT & BREAK-EVEN */}
          {tab === "profit" && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <Calculator className="h-4 w-4 text-amber-500" /> Interactive Break-Even Calculator
              </h3>
              <div className="grid gap-3 sm:grid-cols-4">
                {[
                  ["Monthly Fixed Costs", beFixed, setBeFixed],
                  ["Avg Selling Price", bePrice, setBePrice],
                  ["Avg Variable Cost", beVar, setBeVar],
                  ["Target Profit", beTarget, setBeTarget],
                ].map(([label, val, setter]) => (
                  <label key={label as string} className="space-y-1 text-xs">
                    <span className="font-semibold">{label as string}</span>
                    <input
                      type="number"
                      min={0}
                      value={val as string}
                      onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                      className="h-9 w-full rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800"
                    />
                  </label>
                ))}
              </div>
              <div className="rounded-xl bg-zinc-50 p-4 text-xs dark:bg-zinc-800/50">
                {breakEven.valid ? (
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div><p className="text-zinc-500">Contribution / Unit</p><p className="text-base font-bold">{formatCurrency(breakEven.contributionPerUnit, data.currency)}</p></div>
                    <div><p className="text-zinc-500">Break-Even Units</p><p className="text-base font-bold">{breakEven.breakEvenUnits?.toLocaleString()}</p></div>
                    <div><p className="text-zinc-500">Break-Even Revenue</p><p className="text-base font-bold text-amber-600">{formatCurrency(breakEven.breakEvenRevenue ?? 0, data.currency)}</p></div>
                    <div><p className="text-zinc-500">Daily Sales Needed</p><p className="text-base font-bold text-emerald-600">{formatCurrency(breakEven.requiredDailySales ?? 0, data.currency)}</p></div>
                  </div>
                ) : (
                  <p className="font-semibold text-rose-600">{breakEven.reason}</p>
                )}
              </div>
            </div>
          )}

          {/* MENU & PRICE SIMULATOR */}
          {tab === "menu" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold">
                  <UtensilsCrossed className="h-4 w-4 text-amber-500" /> What-If Price &amp; Profit Simulator (Estimate Only)
                </h3>
                <div className="grid gap-3 sm:grid-cols-5">
                  {[
                    ["Current Price", simPrice, setSimPrice],
                    ["Proposed Price", simNewPrice, setSimNewPrice],
                    ["Unit Cost", simCost, setSimCost],
                    ["Expected Qty", simQty, setSimQty],
                    ["Demand Δ %", simDemandDelta, setSimDemandDelta],
                  ].map(([label, val, setter]) => (
                    <label key={label as string} className="space-y-1 text-xs">
                      <span className="font-semibold">{label as string}</span>
                      <input
                        type="number"
                        value={val as string}
                        onChange={(e) => (setter as (v: string) => void)(e.target.value)}
                        className="h-9 w-full rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800"
                      />
                    </label>
                  ))}
                </div>
                <div className="mt-3 grid gap-3 rounded-xl bg-zinc-50 p-4 text-xs sm:grid-cols-4 dark:bg-zinc-800/50">
                  <div><p className="text-zinc-500">Current Contribution</p><p className="text-base font-bold">{formatCurrency(priceSim.currentContribution, data.currency)}</p></div>
                  <div><p className="text-zinc-500">Proposed Contribution</p><p className="text-base font-bold">{formatCurrency(priceSim.proposedContribution, data.currency)}</p></div>
                  <div><p className="text-zinc-500">Margin Change</p><p className="text-base font-bold">{priceSim.currentMarginPercent}% → {priceSim.proposedMarginPercent}%</p></div>
                  <div><p className="text-zinc-500">Total Profit Impact</p><p className={cn("text-base font-bold", priceSim.totalDifference >= 0 ? "text-emerald-600" : "text-rose-600")}>{priceSim.totalDifference >= 0 ? "+" : ""}{formatCurrency(priceSim.totalDifference, data.currency)}</p></div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-100 text-[11px] uppercase text-zinc-500 dark:border-zinc-800">
                      <th className="py-2 pr-3">Dish</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">Qty Sold</th>
                      <th className="py-2 pr-3">Mix %</th>
                      <th className="py-2 pr-3">Revenue</th>
                      <th className="py-2">Classification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {data.menuEngineering.items.slice(0, 15).map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-3 font-semibold">{item.name}</td>
                        <td className="py-2 pr-3 text-zinc-500">{item.categoryName}</td>
                        <td className="py-2 pr-3">{item.quantitySold}</td>
                        <td className="py-2 pr-3">{item.salesMixPercent}%</td>
                        <td className="py-2 pr-3 font-semibold">{formatCurrency(item.revenue, data.currency)}</td>
                        <td className="py-2"><span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold dark:bg-zinc-800">{item.quadrant.replace(/_/g, " ")}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* FORECASTING */}
          {tab === "forecast" && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div>
                <h3 className="text-sm font-bold">7-Day Statistical Sales Forecast</h3>
                <p className="text-xs text-zinc-500">
                  Method: {data.forecast.method} · {data.forecast.note}
                </p>
              </div>
              {!data.forecast.sufficientData ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 text-xs text-amber-800">
                  {data.forecast.note}
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {data.forecast.next7Days.map((day) => (
                    <div key={day.date} className="rounded-xl border border-zinc-200 p-3.5 text-xs dark:border-zinc-800">
                      <p className="font-bold text-amber-600">{day.weekday} · {day.date}</p>
                      <p className="mt-1 text-base font-bold">{formatCurrency(day.predictedRevenue, data.currency)}</p>
                      <p className="text-[11px] text-zinc-500">~{day.predictedOrders} orders</p>
                      <p className="mt-1 text-[10px] text-zinc-400">
                        Range: {formatCurrency(day.lowRevenue, data.currency)} – {formatCurrency(day.highRevenue, data.currency)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* HEALTH & TARGETS */}
          {tab === "health" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold">Business Health Score</h3>
                    <p className="text-xs text-zinc-500">
                      Data coverage: {data.health.dataCoveragePercent}% {data.health.provisional ? "(Provisional — missing dimensions reweighted)" : ""}
                    </p>
                  </div>
                  <p className="text-3xl font-extrabold text-amber-600">
                    {data.health.overallScore !== null ? `${data.health.overallScore}/100` : "—"}
                  </p>
                </div>
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  {data.health.dimensions.map((d) => (
                    <div key={d.key} className="rounded-xl border border-zinc-100 p-3 text-xs dark:border-zinc-800">
                      <p className="font-semibold">{d.label}</p>
                      <p className="mt-1 text-lg font-bold">{d.score !== null ? d.score : "N/A"}</p>
                      <p className="text-[10px] text-zinc-500">{d.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <h3 className="flex items-center gap-1.5 text-sm font-bold">
                  <Target className="h-4 w-4 text-amber-500" /> Business Targets
                </h3>
                <form onSubmit={addTarget} className="flex flex-wrap gap-2">
                  <input required value={targetName} onChange={(e) => setTargetName(e.target.value)} placeholder="Target name (e.g. Monthly Sales Goal)" className="h-9 flex-1 min-w-44 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
                  <select value={targetMetric} onChange={(e) => setTargetMetric(e.target.value as BusinessTarget["metric"])} className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800">
                    <option value="NET_SALES">Net Sales</option>
                    <option value="ORDER_COUNT">Order Count</option>
                    <option value="AOV">Avg Order Value</option>
                  </select>
                  <input type="number" min={1} value={targetValue} onChange={(e) => setTargetValue(e.target.value)} className="h-9 w-32 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
                  <Button type="submit" size="sm"><Plus className="mr-1 h-3.5 w-3.5" /> Add Target</Button>
                </form>
                <div className="space-y-2">
                  {data.targets.map((t) => (
                    <div key={t.id} className="rounded-xl border border-zinc-100 p-3 text-xs dark:border-zinc-800">
                      <div className="flex justify-between">
                        <span className="font-bold">{t.name}</span>
                        <span className="font-semibold text-amber-600">{t.evaluation.progressPercent}% · {t.evaluation.status}</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.min(100, t.evaluation.progressPercent)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* CUSTOM REPORTS */}
          {tab === "reports" && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <h3 className="flex items-center gap-1.5 text-sm font-bold">
                <FileSpreadsheet className="h-4 w-4 text-amber-500" /> Allowlisted Custom Report Builder
              </h3>
              <form onSubmit={saveReport} className="flex flex-wrap gap-2">
                <input required value={reportName} onChange={(e) => setReportName(e.target.value)} placeholder="Report name" className="h-9 flex-1 min-w-44 rounded-xl border border-zinc-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
                <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800">
                  {["Sales", "Orders", "Finance", "Inventory", "Customers", "Delivery", "Loyalty", "Complaints"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
                <select value={reportMetric} onChange={(e) => setReportMetric(e.target.value)} className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800">
                  {["Net Sales", "Order Count", "Avg Order Value", "Discounts", "Operating Expenses"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
                <select value={reportDim} onChange={(e) => setReportDim(e.target.value)} className="h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800">
                  {["Date", "Order Channel", "Category", "Product"].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
                <Button type="submit" size="sm"><Plus className="mr-1 h-3.5 w-3.5" /> Save Report</Button>
              </form>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {data.savedReports.map((r) => (
                  <div key={r.id} className="rounded-xl border border-zinc-200 p-3.5 text-xs dark:border-zinc-800">
                    <p className="font-bold">{r.name}</p>
                    <p className="text-[11px] text-zinc-500">{r.reportType} · {r.metric} by {r.dimension}</p>
                  </div>
                ))}
                {data.savedReports.length === 0 && (
                  <p className="text-xs text-zinc-500">No saved reports yet.</p>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
