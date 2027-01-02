"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, Printer, Search } from "lucide-react";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { DataTable } from "@/components/ui/DataTable";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { downloadCsv, downloadXlsx, type Cell } from "./export";

export function PageShell({ title, description, onRefresh, actions, error, stale, loading, children }: {
  title: string;
  description: string;
  onRefresh: () => Promise<unknown>;
  actions?: React.ReactNode;
  error?: string | null;
  /** Why the newest data could not be loaded, while older data is still shown. */
  stale?: string | null;
  loading: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900">{title}</h1>
          <p className="text-sm text-zinc-500">{description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RefreshButton onRefresh={onRefresh} />
          {actions}
        </div>
      </div>
      {stale && !error && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">This page may be out of date. {stale}</p>}
      {error ? (
        <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</p>
      ) : loading ? (
        <PageSkeleton />
      ) : (
        children
      )}
    </div>
  );
}

export function Stat({ href, ...card }: React.ComponentProps<typeof DashboardCard> & { href?: string }) {
  return href ? <Link href={href} className="block"><DashboardCard {...card} /></Link> : <DashboardCard {...card} />;
}

const TONES: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  Available: "success", FRESH: "success", APPROVED: "success", RECEIVED: "success",
  "Low Stock": "warning", SOON: "warning", PENDING: "warning", AWAITING_APPROVAL: "warning", PARTIALLY_RECEIVED: "warning",
  "Out of Stock": "danger", TODAY: "danger", EXPIRED: "danger", REJECTED: "danger", CANCELLED: "danger",
};

export const label = (value: string) => (value.includes("_") || value === value.toUpperCase() ? value.replaceAll("_", " ").toLowerCase() : value);

export const Status = ({ value }: { value: string }) => (
  <Badge variant={TONES[value] ?? "neutral"} className="capitalize">{label(value)}</Badge>
);

export const day = (value: string | Date | null | undefined) => (value ? new Date(value).toISOString().slice(0, 10) : "—");

export interface Column<T> {
  header: string;
  /** Used for sorting, searching and export. */
  value: (row: T) => Cell;
  render?: (row: T) => React.ReactNode;
}

const PAGE_SIZE = 10;

export function RecordTable<T extends { id: string }>({ name, rows, columns, filters = [], actions, empty, exportable = true, initialFilters }: {
  name: string;
  rows: T[];
  columns: Column<T>[];
  filters?: { label: string; value: (row: T) => string }[];
  actions?: (row: T) => React.ReactNode;
  empty?: string;
  exportable?: boolean;
  initialFilters?: Record<string, string>;
}) {
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Record<string, string>>(initialFilters ?? {});
  const [sort, setSort] = useState<{ column: number; down: boolean } | null>(null);
  const [page, setPage] = useState(1);

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const matched = rows.filter(
      (row) =>
        (!needle || columns.some((c) => String(c.value(row) ?? "").toLowerCase().includes(needle))) &&
        filters.every((f) => !chosen[f.label] || f.value(row) === chosen[f.label])
    );
    if (!sort) return matched;
    const value = columns[sort.column].value;
    return [...matched].sort((a, b) => {
      const [x, y] = [value(a) ?? "", value(b) ?? ""];
      const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return sort.down ? -order : order;
    });
  }, [rows, columns, filters, search, chosen, sort]);

  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const exported = () => [columns.map((c) => c.header), shown.map((row) => columns.map((c) => c.value(row)))] as const;
  const select = "h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs text-zinc-700";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <label className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <input aria-label={`Search ${name}`} placeholder={`Search ${name.toLowerCase()}…`} value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="h-9 w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40" />
        </label>
        {filters.map((filter) => (
          <select key={filter.label} aria-label={filter.label} className={select} value={chosen[filter.label] ?? ""}
            onChange={(e) => { setChosen({ ...chosen, [filter.label]: e.target.value }); setPage(1); }}>
            <option value="">{filter.label}: all</option>
            {[...new Set(rows.map(filter.value))].filter(Boolean).sort().map((v) => <option key={v} value={v}>{label(v)}</option>)}
          </select>
        ))}
        <select aria-label="Sort by" className={select} value={sort ? `${sort.column}:${sort.down}` : ""}
          onChange={(e) => {
            const [column, down] = e.target.value.split(":");
            setSort(e.target.value ? { column: Number(column), down: down === "true" } : null);
          }}>
          <option value="">Sort: default</option>
          {columns.flatMap((c, i) => [
            <option key={`${i}a`} value={`${i}:false`}>{c.header} ↑</option>,
            <option key={`${i}d`} value={`${i}:true`}>{c.header} ↓</option>,
          ])}
        </select>
        {(search || Object.values(chosen).some(Boolean) || sort) && (
          <Button size="sm" variant="ghost" onClick={() => { setSearch(""); setChosen({}); setSort(null); setPage(1); }}>Clear</Button>
        )}
        {exportable && (
          <>
            <Button size="sm" variant="outline" leftIcon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCsv(name, ...exported())}>CSV</Button>
            <Button size="sm" variant="outline" onClick={() => downloadXlsx(name, ...exported())}>Excel</Button>
            <Button size="sm" variant="outline" aria-label="Print or save as PDF" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /></Button>
          </>
        )}
      </div>
      <DataTable
        data={shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)}
        keyExtractor={(row) => row.id}
        resetKey={`${current}${search}${JSON.stringify(chosen)}`}
        emptyTitle={empty ?? "No records found"}
        columns={[
          ...columns.map((c) => ({ key: c.header, header: c.header, render: (row: T) => c.render?.(row) ?? c.value(row) ?? "—" })),
          ...(actions ? [{ key: "actions", header: "", className: "print:hidden", render: (row: T) => <div className="flex justify-end gap-1">{actions(row)}</div> }] : []),
        ]}
      />
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs text-zinc-500 print:hidden">
          Page {current} of {pages} · {shown.length} records
          <Button size="sm" variant="outline" disabled={current === 1} onClick={() => setPage(current - 1)}>Previous</Button>
          <Button size="sm" variant="outline" disabled={current === pages} onClick={() => setPage(current + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
