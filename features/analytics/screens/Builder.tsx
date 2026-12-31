"use client";

import React, { useEffect, useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { DATA_SETS, DIMENSIONS, mismatch, TIME, type DataSet, type DataSetKey, type Definition } from "@/lib/analytics/builder";
import { TOPICS } from "@/lib/realtime/topics";
import type { ReportView, SavedReportView } from "@/services/analytics/reports.service";
import { call, Check, Chips, downloadExport, Field, FIELD, flip, Loading, NotReady, Panel, periodName, PERIODS, Problem, useAnalytics, useChange, usePage, type Wire } from "../shared";
import { ChartPanel, Notices, TablePanel } from "../SheetView";

const setOf = (key: DataSetKey): DataSet => DATA_SETS[key];
const START: Definition = { dataset: "sales", metrics: ["net", "orders"], dimension: "day", filters: {}, period: { key: "this_month" }, chart: "columns" };
const CHARTS = [["columns", "Columns"], ["lines", "Lines"], ["bars", "Bars"], ["none", "Table only"]] as const;
type Data = { ready: boolean; reports: SavedReportView[]; sets: DataSetKey[] };

/** Choices that cannot go together are switched off with the reason, so a wrong report cannot be asked for. */
export function Builder() {
  const { params, go } = usePage();
  const { data, error, refresh } = useAnalytics<Data>("reports", {}, TOPICS.savedReports);
  const own = params.get("report");
  const saved = data?.reports.find((r) => r.id === own);
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  if (own && !saved) return <Problem text="This report no longer exists, or your role may not open it." retry={() => go({ report: null })} />;
  return <Editor key={own ?? "new"} data={data} saved={saved} refresh={refresh} />;
}

function Editor({ data, saved, refresh }: { data: Wire<Data>; saved?: Wire<SavedReportView>; refresh: () => unknown }) {
  const { go } = usePage();
  const first = data.sets.includes(START.dataset) || !data.sets[0] ? START : { ...START, dataset: data.sets[0], metrics: [Object.keys(setOf(data.sets[0]).metrics)[0]] };
  const [d, setD] = useState<Definition>((saved?.definition as Definition | undefined) ?? first);
  const [view, setView] = useState<Wire<ReportView> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [naming, setNaming] = useState<{ name: string; shared: boolean; copy: boolean } | null>(null);
  const { busy, send, run } = useChange(refresh);
  const set = setOf(d.dataset);
  const change = (next: Partial<Definition>) => setD((now) => ({ ...now, ...next }));
  const waiting = d.period.key === "custom" && (!d.period.from || !d.period.to || d.period.from > d.period.to);
  const text = JSON.stringify(d);

  // The preview follows the choices. An answer that arrives late is dropped.
  useEffect(() => {
    const definition = JSON.parse(text) as Definition;
    if (!definition.metrics.length || waiting) return;
    let current = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try { const next = await call<Wire<ReportView>>("/api/analytics/reports", "POST", { action: "run", data: { definition } }); if (current) { setView(next); setProblem(null); } }
      catch (failure) { if (current) { setProblem((failure as Error).message); setView(null); } }
      finally { if (current) setLoading(false); }
    }, 300);
    return () => { current = false; clearTimeout(timer); };
  }, [text, waiting]);

  const filterable = set.dimensions.filter((name) => !(name in TIME) && view?.definition.dataset === d.dataset && (view.choices[name]?.length ?? 0) > 1);
  const title = saved?.name ?? "New report";
  return (
    <div className="space-y-4">
      {!data.ready && <NotReady />}
      <Panel title={title} note={saved ? `Made by ${saved.by || "a colleague"}${saved.own ? "" : ". Save it as a copy to change it"}` : "Choose the data, then what to show. The preview below follows."} actions={<>
        {saved && <Button size="sm" variant="ghost" onClick={() => go({ report: null })}>Start a new one</Button>}
        {(["pdf", "xlsx", "csv"] as const).map((format) => <Button key={format} size="sm" variant="outline" disabled={busy || !view} onClick={() => void run(() => downloadExport({ format, name: title === "New report" ? undefined : title, definition: d }))}>{format === "xlsx" ? "Excel" : format.toUpperCase()}</Button>)}
        <Button size="sm" disabled={!data.ready || !view} onClick={() => (saved?.own ? setNaming({ name: saved.name, shared: saved.shared, copy: false }) : setNaming({ name: saved ? `${saved.name} (copy)` : "", shared: false, copy: true }))}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Data" hint={set.about}>{(p) => <select {...p} className={FIELD} value={d.dataset} onChange={(e) => { const next = e.target.value as DataSetKey; setD({ ...d, dataset: next, metrics: [Object.keys(setOf(next).metrics)[0]], dimension: "day", filters: {} }); }}>{data.sets.map((k) => <option key={k} value={k}>{DATA_SETS[k as DataSetKey].label}</option>)}</select>}</Field>
          <Field label="Split by">{(p) => <select {...p} className={FIELD} value={d.dimension} onChange={(e) => change({ dimension: e.target.value, metrics: d.metrics.filter((m) => !mismatch(d.dataset, m, e.target.value)) })}>{[...set.dimensions, "none"].map((name) => <option key={name} value={name}>{DIMENSIONS[name]}</option>)}</select>}</Field>
          <Field label="Dates">{(p) => <select {...p} className={FIELD} value={d.period.key} onChange={(e) => change({ period: { ...d.period, key: e.target.value } })}>{PERIODS.map((k) => <option key={k} value={k}>{periodName(k)}</option>)}</select>}</Field>
          <Field label="Chart">{(p) => <select {...p} className={FIELD} value={d.chart} onChange={(e) => change({ chart: e.target.value as Definition["chart"] })}>{CHARTS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Field>
          {d.period.key === "custom" && <><Field label="From">{(p) => <input {...p} type="date" className={FIELD} value={d.period.from ?? ""} onChange={(e) => change({ period: { ...d.period, from: e.target.value || undefined } })} />}</Field><Field label="To">{(p) => <input {...p} type="date" min={d.period.from} className={FIELD} value={d.period.to ?? ""} onChange={(e) => change({ period: { ...d.period, to: e.target.value || undefined } })} />}</Field></>}
        </div>
        <fieldset className="mt-4"><legend className="text-xs font-semibold text-zinc-700">Figures (up to six)</legend><div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(set.metrics).map(([key, m]) => { const why = mismatch(d.dataset, key, d.dimension); return <Check key={key} label={m.label} hint={why ?? undefined} disabled={!!why || (!d.metrics.includes(key) && d.metrics.length >= 6)} checked={d.metrics.includes(key)} onChange={() => change({ metrics: flip(d.metrics, key) })} />; })}</div></fieldset>
        {filterable.length > 0 && <details className="mt-3"><summary className="min-h-9 cursor-pointer py-2 text-xs font-semibold text-zinc-700">Filters{Object.values(d.filters).some((v) => v.length) ? ` (${Object.values(d.filters).filter((v) => v.length).length} in use)` : ""}</summary><div className="space-y-3">{filterable.map((name) => <Chips key={name} label={`${DIMENSIONS[name]} (none chosen means all)`} options={[...new Set([...(view?.choices[name] ?? []), ...(d.filters[name] ?? [])])].map((v) => [v, v] as const)} value={d.filters[name] ?? []} onChange={(v) => change({ filters: { ...d.filters, [name]: v } })} />)}</div></details>}
      </Panel>
      {!d.metrics.length ? <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">Choose at least one figure.</p> : waiting ? <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">Choose the first and the last day.</p> : problem ? <Problem text={problem} retry={() => setD({ ...d })} /> : !view ? <Loading /> : (
        <div className="space-y-4" aria-busy={loading}>
          <p className="text-[11px] text-zinc-500">{view.period.from} to {view.period.to}. {view.records.toLocaleString("en-US")} records.</p>
          <Notices items={view.sheet.notices} />
          {view.sheet.charts.map((c) => <ChartPanel key={c.id} chart={c} currency={view.currency} />)}
          {view.sheet.tables.map((t) => <TablePanel key={`${t.id}${text}`} table={t} currency={view.currency} />)}
        </div>
      )}
      {naming && <BottomSheet title={naming.copy ? "Save this report" : "Save changes"} onClose={() => setNaming(null)} footer={<Button className="w-full" isLoading={busy} disabled={!naming.name.trim()} onClick={async () => { const reply = await send<{ id: string }>("reports", "save", { ...(naming.copy ? {} : { id: saved!.id }), name: naming.name.trim(), shared: naming.shared, definition: d }, "Report saved"); if (reply) { setNaming(null); go({ report: reply.id }); } }}>Save</Button>}>
        <div className="space-y-3"><Field label="Name" required>{(p) => <input {...p} className={FIELD} maxLength={80} value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value })} />}</Field><Check label="Share with the team" hint="Colleagues see it only if their role may see this data" checked={naming.shared} onChange={(shared) => setNaming({ ...naming, shared })} /></div>
      </BottomSheet>}
    </div>
  );
}
