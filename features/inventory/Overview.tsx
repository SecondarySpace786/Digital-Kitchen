"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, Boxes, CalendarClock, Flame, Package, PackageX, ShoppingCart, Trash2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { inventoryOverview } from "@/services/inventory/reports.service";
import { formatQuantity } from "@/lib/inventory/units";
import { formatCurrency } from "@/lib/utils";
import { downloadCsv } from "./export";
import { PageShell, RecordTable, Stat } from "./parts";
import type { ScreenProps } from "./screen";
import { useResource } from "./useResource";

type Data = Awaited<ReturnType<typeof inventoryOverview>>;
type Point = { label: string; value: number; other?: number };

export function BarChart({ title, points, currency, series }: { title: string; points: Point[]; currency: string; series?: [string, string] }) {
  const top = Math.max(1, ...points.flatMap((p) => [p.value, p.other ?? 0]));
  const bar = (value: number, color: string, name: string) => (
    <div className="h-2 rounded-full bg-zinc-100">
      <div title={`${name}: ${formatCurrency(value, currency)}`} className={`h-2 rounded-full transition-[width] duration-700 ${color}`} style={{ width: `${(value / top) * 100}%` }} />
    </div>
  );
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
      <h2 className="text-sm font-bold text-zinc-900">{title}</h2>
      {series && <p className="text-[11px] text-zinc-500"><span className="text-amber-600">■</span> {series[0]} <span className="text-zinc-400">■</span> {series[1]}</p>}
      <ul className="mt-3 space-y-2">
        {points.length === 0 && <li className="text-xs text-zinc-500">No data yet.</li>}
        {points.map((point) => (
          <li key={point.label} className="grid grid-cols-[6rem_1fr_auto] items-center gap-2 text-xs">
            <span className="truncate text-zinc-600">{point.label}</span>
            <div className="space-y-1">
              {bar(point.value, "bg-amber-500", series?.[0] ?? title)}
              {series && bar(point.other ?? 0, "bg-zinc-400", series[1])}
            </div>
            <span className="tabular-nums text-zinc-700">{formatCurrency(point.value, currency)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function List({ title, href, rows }: { title: string; href: string; rows: { id: string; label: string; detail: string }[] }) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-zinc-900">{title}</h2>
        <Link href={href} className="text-xs font-semibold text-amber-700 hover:underline">View</Link>
      </div>
      <ul className="mt-2 divide-y divide-zinc-100">
        {rows.length === 0 && <li className="py-2 text-xs text-zinc-500">Nothing to show.</li>}
        {rows.map((row) => (
          <li key={row.id} className="flex justify-between gap-3 py-2 text-xs">
            <span className="truncate text-zinc-800">{row.label}</span>
            <span className="shrink-0 text-zinc-500">{row.detail}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const BASE = "/dashboard/inventory";

export function Overview({ can, currency }: ScreenProps) {
  const { data, error, refresh } = useResource<Data>("overview");
  const money = (value: number | null) => (value === null ? "Hidden" : formatCurrency(value, currency));
  const stats = data?.stats;
  const asMoney = (rows: { id: string; label: string; detail: string }[]) =>
    rows.map((row) => (Number.isNaN(Number(row.detail)) ? row : { ...row, detail: money(Number(row.detail)) }));

  const exportReport = () =>
    data && downloadCsv("inventory-overview", ["Measure", "Value"], Object.entries(data.stats));

  return (
    <PageShell
      title="Inventory Overview"
      description="Monitor ingredients, stock levels, purchases, consumption and inventory health in real time."
      onRefresh={refresh}
      error={error}
      loading={!data}
      actions={
        <>
          {can("inventory.manage") && <Link href={`${BASE}/ingredients?add=1`}><Button size="sm" variant="secondary">Add Ingredient</Button></Link>}
          {can("inventory.purchase") && <Link href={`${BASE}/purchases?add=1`}><Button size="sm" variant="outline">Record Purchase</Button></Link>}
          {can("inventory.stock") && <Link href={`${BASE}/adjustments?add=1`}><Button size="sm" variant="outline">Quick Adjustment</Button></Link>}
          {can("inventory.reports") && <Button size="sm" variant="outline" onClick={exportReport}>Export Report</Button>}
        </>
      }
    >
      {data && stats && (
        <>
          {!data.enabled && (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              Stock is not being deducted from orders yet. Add ingredients and recipes, then switch inventory on in{" "}
              <Link href={`${BASE}/settings`} className="font-semibold underline">Inventory Settings</Link>.
            </p>
          )}
          {data.alerts.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {data.alerts.map((alert) => (
                <Link key={alert.label} href={alert.href} className="motion-pop flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" /> {alert.label}
                </Link>
              ))}
            </div>
          )}
          <div className="motion-stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            <Stat title="Total Ingredients" value={stats.ingredients} icon={<Boxes className="h-5 w-5" />} href={`${BASE}/ingredients`} />
            <Stat title="Inventory Value" value={money(stats.value)} icon={<Wallet className="h-5 w-5" />} href={`${BASE}/ingredients`} />
            <Stat title="Low Stock Items" value={stats.low} icon={<Package className="h-5 w-5" />} href={`${BASE}/ingredients?status=Low+Stock`} />
            <Stat title="Out of Stock" value={stats.out} icon={<PackageX className="h-5 w-5" />} href={`${BASE}/ingredients?status=Out+of+Stock`} />
            <Stat title="Expiring Soon" value={stats.expiring} icon={<CalendarClock className="h-5 w-5" />} href={`${BASE}/expiry`} />
            <Stat title="Today's Purchases" value={money(stats.purchasesToday)} icon={<ShoppingCart className="h-5 w-5" />} href={`${BASE}/movements?type=PURCHASE`} />
            <Stat title="Today's Consumption" value={money(stats.consumptionToday)} icon={<Flame className="h-5 w-5" />} href={`${BASE}/movements?type=CONSUMPTION`} />
            <Stat title="Today's Wastage" value={money(stats.wastageToday)} icon={<Trash2 className="h-5 w-5" />} href={`${BASE}/wastage`} />
          </div>
          {data.charts && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <BarChart title="Consumption vs purchases, last 7 days" series={["Consumed", "Purchased"]} points={data.charts.consumption} currency={currency} />
              <BarChart title="Wastage, last 7 days" points={data.charts.wastage} currency={currency} />
              <BarChart title="Inventory value by category" points={data.charts.byCategory} currency={currency} />
              <BarChart title="Most consumed, last 7 days" points={data.charts.mostUsed} currency={currency} />
              <BarChart title="Monthly purchases" points={data.charts.monthly} currency={currency} />
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            <List title="Low stock" href={`${BASE}/ingredients?status=Low+Stock`} rows={data.lowStock} />
            <List title="Upcoming expiry" href={`${BASE}/expiry`} rows={data.expiringSoon} />
            <List title="Recent purchases" href={`${BASE}/purchases`} rows={asMoney(data.recentPurchases)} />
            <List title="Recent wastage" href={`${BASE}/wastage`} rows={data.recentWastage} />
            <List title="Supplier balances" href={`${BASE}/suppliers`} rows={asMoney(data.payables)} />
            <List title="Dishes running short" href={`${BASE}/recipes`} rows={data.affectedDishes} />
          </div>
          <section className="space-y-2">
            <h2 className="text-sm font-bold text-zinc-900">Reorder suggestions</h2>
            <RecordTable
              name="Reorder suggestions"
              rows={data.reorder.map((r) => ({ ...r, id: r.ingredientId }))}
              empty="Nothing needs ordering right now."
              columns={[
                { header: "Ingredient", value: (r) => r.ingredient },
                { header: "Available", value: (r) => r.available, render: (r) => formatQuantity(r.available, r.baseUnit) },
                { header: "Daily use", value: (r) => r.dailyUsage, render: (r) => (r.dailyUsage ? formatQuantity(r.dailyUsage, r.baseUnit) : "No history") },
                { header: "Days left", value: (r) => r.daysLeft },
                { header: "Suggested", value: (r) => r.quantity, render: (r) => formatQuantity(r.quantity, r.baseUnit) },
                { header: "Supplier", value: (r) => r.supplier },
                { header: "Estimated cost", value: (r) => r.cost, render: (r) => money(r.cost) },
                { header: "Why", value: (r) => r.reason },
              ]}
              actions={() => can("inventory.purchase") && <Link href={`${BASE}/purchases?add=1`}><Button size="sm" variant="outline">Create order</Button></Link>}
            />
          </section>
        </>
      )}
    </PageShell>
  );
}
