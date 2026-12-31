"use client";

import React, { useState } from "react";
import { Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { Button } from "@/components/ui/Button";
import { UrlTabs, useUrlState } from "@/components/ui/UrlTabs";
import { useKept } from "@/features/delivery/hub/parts";
import { ANALYTICS, tabsFor, type PageKey } from "@/lib/analytics/pages";
import { GRAINS } from "@/lib/analytics/buckets";
import type { Drill } from "@/lib/analytics/sheet";
import { cn } from "@/lib/utils";
import { DishSheet } from "./DishSheet";
import { RecordsSheet } from "./Records";
import { BreakEven } from "./screens/BreakEven";
import { Builder } from "./screens/Builder";
import { Forecast } from "./screens/Forecast";
import { Health } from "./screens/Health";
import { Insights } from "./screens/Insights";
import { MenuMatrix } from "./screens/MenuMatrix";
import { PeakHours } from "./screens/PeakHours";
import { ExportHistory, SavedReports, Schedules } from "./screens/Reports";
import { Simulator } from "./screens/Simulator";
import { Targets } from "./screens/Targets";
import { AnalyticsContext, downloadFile, FIELD, Loading, periodName, PERIODS, Problem, useAnalytics, useChange, type Rights, type View } from "./shared";
import { SheetView } from "./SheetView";

/** Tabs with their own screen. Every other tab is drawn from its sheet. */
const SCREENS: Record<string, React.ComponentType<{ view: View }>> = {
  "overview.health": Health, "overview.insights": Insights, "overview.targets": Targets, "overview.forecast": Forecast, "sales.peak": PeakHours, "profit.breakeven": BreakEven, "profit.simulator": Simulator, "menu.simulator": Simulator, "menu.engineering": MenuMatrix,
};
const TOOLS: Record<string, React.ComponentType> = { builder: Builder, saved: SavedReports, scheduled: Schedules, history: ExportHistory };
/** Tabs that always speak about today or about the dates of their own records. */
const NO_PERIOD = ["overview.targets", "overview.forecast"];
const BY_TIME = ["sales.overview"];
/** Choices that belong to one tab and are left behind when another opens. */
const TAB_CHOICES = ["grain", "metric", "horizon", "byCategory", "state", "mode", "report"];

function PeriodBar({ params, go, fallback, grains }: { params: URLSearchParams; go: (change: Record<string, string | null>) => void; fallback: string; grains: boolean }) {
  const period = params.get("period") ?? fallback;
  const box = cn(FIELD, "w-auto");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Period" className={box} value={period} onChange={(e) => go({ period: e.target.value, from: null, to: null })}>{PERIODS.map((p) => <option key={p} value={p}>{periodName(p)}</option>)}</select>
      {period === "custom" && (["from", "to"] as const).map((edge) => <input key={edge} type="date" aria-label={edge === "from" ? "First day" : "Last day"} className={box} value={params.get(edge) ?? ""} min={edge === "to" ? params.get("from") ?? undefined : undefined} max={edge === "from" ? params.get("to") ?? undefined : undefined} onChange={(e) => go({ [edge]: e.target.value || null })} />)}
      {grains && <select aria-label="Group by" className={box} value={params.get("grain") ?? ""} onChange={(e) => go({ grain: e.target.value || null })}><option value="">Automatic steps</option>{Object.entries(GRAINS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}
    </div>
  );
}

export function AnalyticsPage({ page, tabs, rights }: { page: PageKey; tabs: string[]; rights: Rights }) {
  const { params, go } = useUrlState();
  const { label, description } = ANALYTICS[page];
  const list = tabsFor(page).filter(([key]) => tabs.includes(key));
  const asked = params.get("tab");
  const tab = asked && tabs.includes(asked) ? asked : list[0][0];
  const name = `${page}.${tab}`;
  const isTool = page === "reports";
  const [drill, setDrill] = useState<{ drill: Drill; title?: string } | null>(null);

  const period: Record<string, string> = {};
  for (const key of ["period", "from", "to"]) if (params.get(key)) period[key] = params.get(key)!;
  const waiting = period.period === "custom" && (!period.from || !period.to || period.from > period.to);
  const choices = Object.fromEntries(["grain", "metric", "horizon", "byCategory"].flatMap((key) => (params.get(key) ? [[key, params.get(key)!]] : [])));
  const query = { page, tab, ...period, ...choices };
  const { data, error, refresh } = useAnalytics<View>("sheet", isTool || waiting ? null : query);
  // The last answer of the same tab stays while new dates load, so the page does not jump.
  const kept = useKept(data as View | null);
  const view = kept && kept.page === page && kept.tab === tab ? kept : null;
  const { busy, run } = useChange();
  const save = (format: string) => void run(() => downloadFile(`/api/analytics/sheet?${new URLSearchParams({ ...query, format })}`));
  const context = { view, params, go, refresh, rights, open: (next: Drill, title?: string) => setDrill({ drill: next, title }) };
  const Screen = SCREENS[name] ?? SheetView, Tool = TOOLS[tab];
  const spec = tabsFor(page).find(([key]) => key === tab)![1];

  return (
    <AnalyticsContext.Provider value={context}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0"><h1 className="text-2xl font-bold tracking-tight text-zinc-900">{label}</h1><p className="text-sm text-zinc-500 print:hidden">{description}</p>{view && <p className="hidden text-xs print:block">{view.title}, {view.period.from} to {view.period.to}, {view.restaurant}</p>}</div>
          {!isTool && <div className="flex flex-wrap items-center gap-2 print:hidden"><RefreshButton onRefresh={refresh} />
            {!spec.tool && ([["pdf", "PDF", FileText], ["xlsx", "Excel", FileSpreadsheet], ["csv", "CSV", Download]] as const).map(([format, text, Icon]) => <Button key={format} size="sm" variant="outline" disabled={busy || !view} leftIcon={<Icon className="h-3.5 w-3.5" />} onClick={() => save(format)}>{text}</Button>)}
            <Button size="sm" variant="outline" leftIcon={<Printer className="h-3.5 w-3.5" />} onClick={() => window.print()}>Print</Button></div>}
        </div>
        <div className="print:hidden"><UrlTabs label={label} tabs={list.map(([key, t]) => [key, t.label] as const)} current={tab} onOpen={(next) => go({ tab: next === tabsFor(page)[0][0] ? null : next, ...Object.fromEntries(TAB_CHOICES.map((k) => [k, null])) })} /></div>
        {isTool ? <Tool /> : <>
          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            {NO_PERIOD.includes(name) ? <span /> : <PeriodBar params={params} go={go} fallback={view?.period.key ?? "this_month"} grains={BY_TIME.includes(name)} />}
            {view && <p className="text-[11px] text-zinc-500">{!NO_PERIOD.includes(name) && <>{view.period.from} to {view.period.to}, compared with {view.previous.from} to {view.previous.to}{view.period.running ? " up to the same time" : ""}. </>}Updated {new Date(view.updatedAt).toLocaleTimeString("en-GB", { timeZone: view.timezone })}.</p>}
          </div>
          {error && view && <Problem text={error} retry={refresh} />}
          {waiting ? <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">Choose the first and the last day.</p> : !view ? (error ? <Problem text={error} retry={refresh} /> : <Loading />) : <Screen key={name} view={view} />}
        </>}
      </div>
      {drill && (drill.drill.list === "dish" ? <DishSheet id={drill.drill.params?.id ?? ""} period={period} onClose={() => setDrill(null)} /> : <RecordsSheet key={JSON.stringify(drill.drill)} drill={drill.drill} title={drill.title} period={period} onClose={() => setDrill(null)} />)}
    </AnalyticsContext.Provider>
  );
}
