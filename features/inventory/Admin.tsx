"use client";

import React, { useState } from "react";
import { useUrlParam } from "@/components/navigation/useUrlParam";
import { Button } from "@/components/ui/Button";
import { PageShell, RecordTable } from "./parts";
import type { ScreenProps } from "./screen";
import { useResource } from "./useResource";

type ReportData = { list: { key: string; title: string; dated: boolean }[]; type: string; title: string; columns: string[]; rows: (string | number | null)[][] };

export function Reports({ params }: ScreenProps) {
  const [type, setType] = useUrlParam("type", params.type ?? "stock");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const query = new URLSearchParams({ type, ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
  const { data, error, refresh } = useResource<ReportData>("reports", query);
  const current = data?.type === type ? data : null;
  const box = "h-9 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs text-zinc-700";

  return (
    <PageShell title="Inventory Reports" description="Built from recorded history. Print a report to save it as a PDF." onRefresh={refresh} error={error} loading={!data}>
      {data && (
        <>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <select aria-label="Report" className={box} value={type} onChange={(e) => setType(e.target.value)}>
              {data.list.map((r) => <option key={r.key} value={r.key}>{r.title}</option>)}
            </select>
            {data.list.find((r) => r.key === type)?.dated && (
              <>
                <label className="text-xs text-zinc-500">From <input type="date" className={box} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
                <label className="text-xs text-zinc-500">To <input type="date" className={box} value={to} onChange={(e) => setTo(e.target.value)} /></label>
                {!from && !to && <span className="text-xs text-zinc-500">Last 30 days</span>}
                {(from || to) && <Button size="sm" variant="ghost" onClick={() => { setFrom(""); setTo(""); }}>Clear dates</Button>}
              </>
            )}
          </div>
          {current && (
            <>
              <h2 className="text-sm font-bold text-zinc-900">{current.title}</h2>
              <RecordTable key={current.type} name={current.title}
                rows={current.rows.map((cells, i) => ({ id: String(i), cells }))}
                columns={current.columns.map((header, i) => ({ header, value: (r: { cells: (string | number | null)[] }) => r.cells[i] }))}
                filters={current.columns.flatMap((header, i) =>
                  ["Ingredient", "Category", "Supplier", "Location", "Employee", "Status", "Type"].includes(header)
                    ? [{ label: header, value: (r: { cells: (string | number | null)[] }) => String(r.cells[i] ?? "") }]
                    : []
                )}
              />
            </>
          )}
        </>
      )}
    </PageShell>
  );
}

type Settings = { enabled: boolean; deductOnApproval: boolean; allowNegative: boolean; adjustmentApproval: boolean; autoAvailability: boolean; expiryWarningDays: number };

const SWITCHES: [keyof Settings, string, string][] = [
  ["enabled", "Enable inventory management", "Orders created from now on reserve and use stock. Older orders are never deducted."],
  ["deductOnApproval", "Deduct as soon as an order is approved", "Off: approval reserves stock and it is deducted when cooking starts."],
  ["allowNegative", "Allow negative stock", "Orders are accepted even when the books say there is not enough."],
  ["adjustmentApproval", "Manual adjustments need approval", "Someone with approval rights must accept each one."],
  ["autoAvailability", "Update dish availability automatically", "Dishes sell out and return with stock. Dishes you switch off stay off."],
];

export function InventorySettingsScreen({ can }: ScreenProps) {
  const { data, error, refresh, run } = useResource<{ settings: Settings }>("settings");
  const [draft, setDraft] = useState<Settings | null>(null);
  const settings = draft ?? data?.settings;
  const change = (patch: Partial<Settings>) => settings && setDraft({ ...settings, ...patch });

  return (
    <PageShell title="Inventory Settings" description="How stock follows your orders. Costs use a weighted average." onRefresh={refresh} error={error} loading={!settings}>
      {settings && (
        <form
          className="max-w-2xl space-y-1 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run("save", settings, "Inventory settings saved")) setDraft(null);
          }}
        >
          {SWITCHES.map(([key, title, hint]) => (
            <label key={key} className="flex cursor-pointer items-start gap-3 py-2 text-sm font-semibold text-zinc-900">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-amber-600" checked={!!settings[key]} onChange={(e) => change({ [key]: e.target.checked })} />
              <span>{title}<span className="block text-xs font-normal text-zinc-500">{hint}</span></span>
            </label>
          ))}
          <label className="flex items-center gap-3 py-2 text-sm font-semibold text-zinc-900">
            Warn about expiry
            <input type="number" min={1} max={365} className="h-9 w-20 rounded-xl border border-zinc-200 px-2 text-sm" value={settings.expiryWarningDays} onChange={(e) => change({ expiryWarningDays: Number(e.target.value) })} />
            days before
          </label>
          {can("settings.manage") && <Button type="submit" variant="secondary" disabled={!draft}>Save settings</Button>}
        </form>
      )}
    </PageShell>
  );
}
