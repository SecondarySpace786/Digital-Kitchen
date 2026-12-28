"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, Banknote, Plus, Receipt, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { BarChart } from "@/features/inventory/Overview";
import { downloadCsv } from "@/features/inventory/export";
import { PageShell, Stat } from "@/features/inventory/parts";
import { formatCurrency } from "@/lib/utils";
import type { financeOverview } from "@/services/finance/reports.service";
import { Lines, Panel, useFinance, usePeriod } from "./shared";

type Data = Extract<Awaited<ReturnType<typeof financeOverview>>, { activated: true }>;

function Trend({ title, days, series, currency }: {
  title: string;
  days: Data["trend"];
  series: [label: string, color: string, value: (d: Data["trend"][number]) => number][];
  currency: string;
}) {
  const top = Math.max(1, ...days.flatMap((d) => series.map(([, , value]) => value(d))));
  return (
    <Panel title={title} note={series.map(([label]) => label).join(" · ")}>
      {days.length === 0 ? <p className="text-xs text-zinc-500">No activity in this period.</p> : (
        <div className="flex h-36 items-end gap-0.5 overflow-x-auto">
          {days.map((day) => (
            <div key={day.day} className="flex h-full min-w-1 flex-1 items-end gap-px"
              title={`${day.day}\n${series.map(([label, , value]) => `${label}: ${formatCurrency(value(day), currency)}`).join("\n")}`}>
              {series.map(([label, color, value]) => (
                <span key={label} className={`w-full rounded-t ${color} transition-[height] duration-700`} style={{ height: `${Math.max(0, (value(day) / top) * 100)}%` }} />
              ))}
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function FinanceOverviewScreen() {
  const { query, picker } = usePeriod();
  const { data: raw, error, refresh } = useFinance<Data>("overview", query);
  const data = raw?.activated ? raw : null;
  const money = (value: number) => formatCurrency(value, data?.currency ?? "PKR");
  const delta = (change: number | null) => (change === null ? "No earlier period to compare" : `${change > 0 ? "+" : ""}${change}% vs previous period`);

  const exportSummary = () => data && downloadCsv("financial-overview", ["Figure", "Amount"], [
    ["Gross sales", data.pnl.grossSales], ["Discounts", data.pnl.discounts], ["Refunds", data.pnl.salesReturns], ["Net sales", data.pnl.netSales],
    ["Cost of goods sold", data.pnl.cogs], ["Gross profit", data.pnl.grossProfit], ["Operating expenses", data.pnl.operatingExpenses], ["Net profit", data.pnl.netProfit],
    ...Object.entries(data.position),
  ]);

  return (
    <PageShell
      title="Financial Overview"
      description={data ? `${data.name} · ${data.period.from} to ${data.period.to} · updated ${new Date(data.updatedAt).toLocaleTimeString()}` : "Sales, costs, cash and profit."}
      onRefresh={refresh}
      error={error}
      loading={!data && !error}
      actions={<>
        {picker}
        <Link href="/dashboard/finance/expenses?add=1"><Button size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />}>Add Expense</Button></Link>
        <Link href="/dashboard/finance/transactions?add=1"><Button size="sm" variant="outline">Record Transaction</Button></Link>
        <Button size="sm" variant="outline" onClick={exportSummary}>Export Report</Button>
      </>}
    >
      {data && <div className="space-y-5">
        {data.alerts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {data.alerts.map((alert) => (
              <Link key={alert.id} href={alert.href} className="motion-enter flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5" /> {alert.title}
              </Link>
            ))}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat href="/dashboard/finance/profit-loss" title="Net Sales" value={money(data.kpis.netSales.value)} subtitle={delta(data.kpis.netSales.change)} icon={<TrendingUp className="h-5 w-5" />} />
          <Stat href="/dashboard/finance/expenses" title="Operating Expenses" value={money(data.kpis.operatingExpenses.value)} subtitle={delta(data.kpis.operatingExpenses.change)} icon={<Receipt className="h-5 w-5" />} />
          <Stat href="/dashboard/finance/profit-loss" title="Gross Profit" value={money(data.kpis.grossProfit.value)} subtitle={delta(data.kpis.grossProfit.change)} icon={<Banknote className="h-5 w-5" />} />
          <Stat href="/dashboard/finance/profit-loss" title="Net Profit" value={money(data.kpis.netProfit.value)} subtitle={delta(data.kpis.netProfit.change)}
            icon={data.kpis.netProfit.value < 0 ? <TrendingDown className="h-5 w-5" /> : <Wallet className="h-5 w-5" />} />
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Panel title="Sales">
            <Lines currency={data.currency} rows={[["Gross sales", data.pnl.grossSales], ["Discounts", data.pnl.discounts], ["Refunds", data.pnl.salesReturns], ["Cost of goods sold", data.pnl.cogs], ["Labour cost", data.pnl.labour]]} />
            <p className="mt-2 text-xs text-zinc-500">
              Food cost {data.pnl.foodCostPercent ?? "—"}% · Gross margin {data.pnl.grossMargin ?? "—"}% · Net margin {data.pnl.netMargin ?? "—"}% · Prime cost {data.pnl.primeCostPercent ?? "—"}%
            </p>
          </Panel>
          <Panel title="What you have">
            <Lines currency={data.currency} rows={[["Cash and wallets", data.position.cash], ["Bank balance", data.position.bank], ["Inventory value", data.position.inventory], ["Customer receivables", data.position.receivables]]} />
          </Panel>
          <Panel title="What you owe">
            <Lines currency={data.currency} rows={[["Supplier payables", data.position.supplierPayables], ["Outstanding bills", data.position.outstandingBills], ["Tax payable", data.position.tax], ["Tips payable", data.position.tips]]} />
          </Panel>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Trend title="Revenue vs Expenses" currency={data.currency} days={data.trend} series={[["Sales", "bg-amber-500", (d) => d.sales], ["Costs and expenses", "bg-zinc-400", (d) => d.cogs + d.expenses]]} />
          <Trend title="Gross vs Net Profit" currency={data.currency} days={data.trend} series={[["Gross profit", "bg-amber-500", (d) => d.sales - d.cogs], ["Net profit", "bg-emerald-500", (d) => d.sales - d.cogs - d.expenses]]} />
          <Trend title="Food Cost Trend" currency={data.currency} days={data.trend} series={[["Cost of goods", "bg-amber-500", (d) => d.cogs]]} />
          <Trend title="Labour Cost Trend" currency={data.currency} days={data.trend} series={[["Salaries and bonuses", "bg-zinc-500", (d) => d.labour]]} />
          <Panel title="Cash movement" note="Money in and out of cash, bank and wallets">
            <Lines currency={data.currency} rows={[["Cash inflow", data.flow.inflow], ["Cash outflow", data.flow.outflow], ["Net movement", data.flow.net, true], ["Closing cash", data.flow.closing, true]]} />
          </Panel>
          <BarChart title="Expense categories" currency={data.currency} points={data.charts.expenses} />
          <BarChart title="Payment methods" currency={data.currency} points={data.charts.methods} />
          <BarChart title="Revenue by order type" currency={data.currency} points={data.charts.orderTypes} />
          <BarChart title="Supplier spending" currency={data.currency} points={data.charts.suppliers} />
          <BarChart title="Budget vs actual" currency={data.currency} series={["Spent", "Budget"]} points={data.charts.budgets} />
          <BarChart title="Most profitable dishes (estimated)" currency={data.currency} points={data.charts.bestDishes} />
          <BarChart title="Least profitable dishes (estimated)" currency={data.currency} points={data.charts.worstDishes} />
        </div>
        <Panel title="Forecast" note="Estimates from the average of the last 60 days. Not a promise.">
          {data.forecasts.every((f) => !f) ? <p className="text-xs text-zinc-500">At least 14 days of sales are needed before a forecast is shown.</p> : (
            <div className="grid gap-4 sm:grid-cols-3">
              {data.forecasts.map((f) => f && (
                <div key={f.days}>
                  <p className="text-xs font-bold text-zinc-900">Next {f.days} days</p>
                  <Lines currency={data.currency} rows={[["Revenue", f.revenue], ["Expenses", f.expenses], ["Profit", f.profit], ["Cash balance", f.cash]]} />
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>}
    </PageShell>
  );
}
