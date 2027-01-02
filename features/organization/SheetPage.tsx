"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { ChevronDown, Download, FileSpreadsheet, FileText, Printer } from "lucide-react";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { Button } from "@/components/ui/Button";
import { UrlTabs, useUrlState } from "@/components/ui/UrlTabs";
import { AnalyticsContext, downloadFile, FIELD, Loading, Panel, periodName, PERIODS, Problem, useFetched, type PageContext, type Wire } from "@/features/analytics/shared";
import { SheetView } from "@/features/analytics/SheetView";
import { useKept } from "@/features/delivery/hub/parts";
import { useAction } from "@/features/loyalty/shared";
import { GRAINS } from "@/lib/analytics/buckets";
import { HEALTH } from "@/lib/organization/health";
import { orgTabs, type OrgPageKey } from "@/lib/organization/pages";
import { cn } from "@/lib/utils";
import { TOPICS } from "@/lib/realtime/topics";
import type { OrgView } from "@/services/organization/sheets.service";
import { at, BranchPicker, OFFICE, ORG_API, StatusPill, useEveryMinute } from "./shared";

type View = Wire<OrgView>;
type Go = PageContext["go"];
interface Extra { alerts?: { id: string; title: string; message: string; severity: string; href: string | null; at: string }[]; health?: { id: string; name: string; state: keyof typeof HEALTH; why: string }[]; activity?: { id: string; action: string; branch: string; by: string | null; at: string }[]; metrics?: { key: string; label: string }[]; metric?: string }

const PLACES = ["branches", "city", "region"] as const;
const KEPT = ["period", "from", "to", ...PLACES] as const;
const NO_RIGHTS = { configure: false, colleagues: false, purchase: false, review: false, costs: false };
const box = cn(FIELD, "w-auto max-w-full");

function Filters({ view, params, go, noPeriod, grains }: { view: View | null; params: URLSearchParams; go: Go; noPeriod: boolean; grains: boolean }) {
  const [open, setOpen] = useState(false);
  const period = params.get("period") ?? view?.period.key ?? "this_month";
  const ids = (params.get("branches") ?? "").split(",").filter(Boolean);
  const filters = view?.filters;
  const extra = (view?.sheet.extra ?? {}) as Extra;
  return (
    <div className="space-y-2 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        {!noPeriod && <select aria-label="Period" className={box} value={period} onChange={(e) => go({ period: e.target.value, from: null, to: null })}>{PERIODS.map((p) => <option key={p} value={p}>{periodName(p)}</option>)}</select>}
        {!noPeriod && period === "custom" && (["from", "to"] as const).map((edge) => <input key={edge} type="date" aria-label={edge === "from" ? "First day" : "Last day"} className={box} value={params.get(edge) ?? ""} onChange={(e) => go({ [edge]: e.target.value || null })} />)}
        {filters && filters.branches.length > 1 && <Button size="sm" variant="outline" aria-expanded={open} rightIcon={<ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />} onClick={() => setOpen(!open)}>{ids.length ? `${ids.length} of ${filters.branches.length} branches` : "All branches"}</Button>}
        {filters && filters.cities.length > 1 && <select aria-label="City" className={box} value={params.get("city") ?? ""} onChange={(e) => go({ city: e.target.value || null, branches: null })}><option value="">Every city</option>{filters.cities.map((c) => <option key={c}>{c}</option>)}</select>}
        {filters && filters.regions.length > 1 && <select aria-label="Region" className={box} value={params.get("region") ?? ""} onChange={(e) => go({ region: e.target.value || null, branches: null })}><option value="">Every region</option>{filters.regions.map((r) => <option key={r}>{r}</option>)}</select>}
        {extra.metrics && <select aria-label="Compare by" className={box} value={extra.metric} onChange={(e) => go({ metric: e.target.value })}>{extra.metrics.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>}
        {grains && <select aria-label="Group by" className={box} value={params.get("grain") ?? ""} onChange={(e) => go({ grain: e.target.value || null })}><option value="">Automatic steps</option>{Object.entries(GRAINS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}
        {PLACES.some((k) => params.get(k)) && <Button size="sm" variant="ghost" onClick={() => go({ branches: null, city: null, region: null })}>Show all branches</Button>}
      </div>
      {open && filters && <BranchPicker branches={filters.branches} value={ids.length ? ids : filters.branches.map((b) => b.id)} onChange={(next) => go({ branches: next.length && next.length < filters.branches.length ? next.join(",") : null, city: null, region: null })} />}
    </div>
  );
}

const Quiet = ({ children }: { children: React.ReactNode }) => <p className="py-4 text-center text-xs text-zinc-500">{children}</p>;

/** What needs somebody now, which branches are in contact, and what head office did last. */
function Today({ extra }: { extra: Extra }) {
  const { alerts = [], health = [], activity = [] } = extra;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel title="Needs attention" actions={<Link className="text-xs font-semibold text-amber-800 hover:underline" href={`${OFFICE}/health`}>All alerts</Link>}>
        {alerts.length ? <ul className="divide-y divide-zinc-100">{alerts.map((a) => <li key={a.id} className="py-2 text-xs"><p className={cn("font-semibold", a.severity === "urgent" ? "text-rose-700" : "text-zinc-900")}>{a.href ? <Link href={a.href} className="hover:underline">{a.title}</Link> : a.title}</p><p className="text-zinc-500">{a.message}</p></li>)}</ul> : <Quiet>Nothing needs attention.</Quiet>}
      </Panel>
      <Panel title="Branch contact" actions={<Link className="text-xs font-semibold text-amber-800 hover:underline" href={`${OFFICE}/health`}>Details</Link>}>
        {health.length ? <ul className="max-h-72 divide-y divide-zinc-100 overflow-y-auto">{health.map((h) => <li key={h.id} className="flex items-center justify-between gap-2 py-2 text-xs"><span className="min-w-0"><span className="block truncate font-semibold text-zinc-900">{h.name}</span><span className="block break-words text-zinc-500">{h.why}</span></span><StatusPill list={HEALTH} value={h.state} /></li>)}</ul> : <Quiet>No branches chosen.</Quiet>}
      </Panel>
      <Panel title="Recent activity">
        {activity.length ? <ul className="max-h-72 divide-y divide-zinc-100 overflow-y-auto">{activity.map((a) => <li key={a.id} className="py-2 text-xs"><p className="text-zinc-900">{a.action}</p><p className="text-zinc-500">{[a.branch, a.by, at(a.at)].filter(Boolean).join(" · ")}</p></li>)}</ul> : <Quiet>Nothing was recorded yet.</Quiet>}
      </Panel>
    </div>
  );
}

/** One or several tabs of head office figures, with their filters and files. */
export function SheetPage({ page, tabs, title, description, children }: { page: OrgPageKey; tabs: readonly string[]; title: string; description: string; children?: React.ReactNode }) {
  const { params, go } = useUrlState();
  const list = orgTabs(page).filter(([key]) => tabs.includes(key));
  const asked = params.get("tab");
  const [tab, spec] = list.find(([key]) => key === asked) ?? list[0];
  const query = new URLSearchParams({ page, tab });
  for (const key of [...KEPT, "metric", "grain"]) { const value = params.get(key); if (value) query.set(key, value); }
  const waiting = query.get("period") === "custom" && (!query.get("from") || !query.get("to") || query.get("from")! > query.get("to")!);
  const { data, error, refresh } = useFetched<View>(waiting ? null : `${ORG_API}/sheet?${query}`, TOPICS.organization);
  useEveryMinute(refresh);
  const kept = useKept(data);
  const view = kept && kept.page === page && kept.tab === tab ? kept : null;
  const { busy, run } = useAction();
  const save = (format: string) => void run(() => downloadFile(`${ORG_API}/sheet?${new URLSearchParams([...query, ["format", format]])}`));

  const open: PageContext["open"] = useCallback((drill) => {
    const id = drill.params?.id;
    if (drill.list === "branch" && id) go({ branches: id, city: null, region: null });
  }, [go]);
  const context = { view: view as unknown as PageContext["view"], params, go, open, refresh, rights: NO_RIGHTS };
  const shown = view && PLACES.some((k) => params.get(k)) ? view.shown : null;

  return (
    <AnalyticsContext.Provider value={context}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0"><h1 className="text-2xl font-bold tracking-tight text-zinc-900">{title}</h1><p className="text-sm text-zinc-500 print:hidden">{description}</p>{view && <p className="hidden text-xs print:block">{view.title}, {view.period.from} to {view.period.to}, {view.restaurant}</p>}</div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <RefreshButton onRefresh={refresh} />
            {([["pdf", "PDF", FileText], ["xlsx", "Excel", FileSpreadsheet], ["csv", "CSV", Download]] as const).map(([format, text, Icon]) => <Button key={format} size="sm" variant="outline" disabled={busy || !view} leftIcon={<Icon className="h-3.5 w-3.5" />} onClick={() => save(format)}>{text}</Button>)}
            <Button size="sm" variant="outline" leftIcon={<Printer className="h-3.5 w-3.5" />} onClick={() => window.print()}>Print</Button>
          </div>
        </div>
        {list.length > 1 && <div className="print:hidden"><UrlTabs label={title} tabs={list.map(([key, t]) => [key, t.label] as const)} current={tab} onOpen={(next) => go({ tab: next === list[0][0] ? null : next, metric: null, grain: null })} /></div>}
        <Filters view={view} params={params} go={go} noPeriod={!!spec.noPeriod} grains={tab === "trends" || tab === "costs"} />
        {view && <p className="text-[11px] text-zinc-500">{view.demo && <b className="text-amber-800">Sample data. </b>}{shown && <>Only {shown.length ? shown.join(", ") : "no branch"}. </>}{!spec.noPeriod && <>{view.period.from} to {view.period.to}, compared with {view.previous.from} to {view.previous.to}{view.period.running ? " up to the same time" : ""}. </>}Each branch is counted by its own calendar day. Updated {new Date(view.updatedAt).toLocaleTimeString("en-GB", { timeZone: view.timezone })}.</p>}
        {error && view && <Problem text={error} retry={refresh} />}
        {waiting ? <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">Choose the first and the last day.</p>
          : !view ? (error ? <Problem text={error} retry={refresh} /> : <Loading />)
          : <SheetView key={tab} view={view as unknown as NonNullable<PageContext["view"]>} before={tab === "summary" ? <Today extra={view.sheet.extra as Extra} /> : undefined} />}
        {children}
      </div>
    </AnalyticsContext.Provider>
  );
}
