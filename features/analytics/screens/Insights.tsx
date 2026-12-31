"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Info, Settings2, TrendingDown, TrendingUp } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { ALERT_STATES, needsNote, type AlertState } from "@/lib/analytics/alerts";
import { show, type Unit } from "@/lib/analytics/sheet";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import type { AlertList } from "@/services/analytics/alerts.service";
import { RulesSheet } from "../RulesSheet";
import { Blank, Field, FIELD, Loading, NotReady, Panel, Pill, Problem, useAnalytics, useChange, usePage, type View, type Wire } from "../shared";
import { Notices } from "../SheetView";

interface Insight { id: string; tone: "good" | "bad" | "info"; text: string; detail: string; href: string }
type Alert = Wire<AlertList>["alerts"][number];
const ICONS = { good: TrendingUp, bad: TrendingDown, info: Info };
const ACTIONS: Record<string, string> = { ACKNOWLEDGED: "Mark as seen", INVESTIGATING: "Start checking", RESOLVED: "Resolve", DISMISSED: "Dismiss" };
const when = (at: string) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function AlertCard({ alert, currency, onReview }: { alert: Alert; currency: string; onReview: (alert: Alert, to: AlertState) => void }) {
  const { open, rights } = usePage();
  const [history, setHistory] = useState(false);
  const unit = alert.unit as Unit;
  return (
    <li className="space-y-2 rounded-xl border border-zinc-200 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-1.5"><Pill tone={alert.severity === "SERIOUS" ? "bad" : "wait"}>{alert.severity === "SERIOUS" ? "Serious" : "Warning"}</Pill><Pill tone={alert.status === "RESOLVED" ? "good" : alert.status === "OPEN" ? "info" : "plain"}>{ALERT_STATES[alert.status]}</Pill><h3 className="font-bold text-zinc-900">{alert.title}</h3><span className="text-zinc-500">{alert.day}</span></div>
      <p className="text-zinc-700">{alert.explanation}</p>
      <dl className="flex flex-wrap gap-x-5 gap-y-1"><div><dt className="text-[11px] text-zinc-500">Found</dt><dd className="font-bold text-zinc-900 tabular-nums">{show(alert.current, unit, currency)}</dd></div>{alert.comparison !== null && <div><dt className="text-[11px] text-zinc-500">Compared with</dt><dd className="font-bold text-zinc-900 tabular-nums">{show(alert.comparison, unit, currency)}</dd></div>}</dl>
      {alert.evidence.length > 0 && <ul className="space-y-1">{alert.evidence.map((e, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-2 text-zinc-600">{e.drill ? <button type="button" className="cursor-pointer font-semibold text-amber-800 underline underline-offset-2 dark:text-amber-400" onClick={() => open({ list: e.drill!.list, params: e.drill!.params }, e.label)}>{e.label}</button> : <span>{e.label}</span>}{e.value !== null && e.value !== undefined && <b className="tabular-nums">{show(e.value, (e.unit ?? unit) as Unit, currency)}</b>}</li>)}</ul>}
      <p className="text-zinc-600"><b>Where to look:</b> {alert.advice}</p>
      {alert.note && <p className="rounded-lg bg-zinc-50 p-2 text-zinc-600">Note: {alert.note}</p>}
      <div className="flex flex-wrap items-center gap-1.5">{rights.review && alert.next.map((to) => <Button key={to} size="sm" variant={to === "RESOLVED" ? "primary" : "outline"} onClick={() => onReview(alert, to as AlertState)}>{alert.status === "RESOLVED" || alert.status === "DISMISSED" ? "Open again" : ACTIONS[to]}</Button>)}{alert.history.length > 0 && <button type="button" aria-expanded={history} className="min-h-8 cursor-pointer px-2 font-semibold text-zinc-600 underline" onClick={() => setHistory(!history)}>History</button>}</div>
      {history && <ol className="space-y-1 border-l-2 border-zinc-200 pl-3 text-[11px] text-zinc-600">{alert.history.map((s, i) => <li key={i}>{when(s.at)}: {s.by} changed it to {ALERT_STATES[s.to as AlertState]?.toLowerCase()}{s.note ? `. "${s.note}"` : ""}</li>)}</ol>}
    </li>
  );
}

function Alerts({ currency }: { currency: string }) {
  const { params, go, rights } = usePage();
  const state = params.get("state") ?? "open";
  const { data, error, refresh } = useAnalytics<AlertList>("alerts", { state }, TOPICS.businessAlerts);
  const { busy, send } = useChange(refresh);
  const [review, setReview] = useState<{ alert: Alert; to: AlertState } | null>(null);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(false);
  const save = async (alert: Alert, to: AlertState, text?: string) => { if (await send("alerts", "review", { id: alert.id, to, ...(text ? { note: text } : {}) }, ALERT_STATES[to])) { setReview(null); setNote(""); } };
  const count = (...keys: AlertState[]) => keys.reduce((s, k) => s + (data?.counts[k] ?? 0), 0);
  return (
    <Panel title="Alerts" note={`Unusual days compared with your own history. An alert is a question, not an accusation. ${data ? `${data.rules.length} rules watch for you.` : ""}`} actions={<>
      <select aria-label="Alerts to show" value={state} onChange={(e) => go({ state: e.target.value === "open" ? null : e.target.value })} className={cn(FIELD, "w-auto")}><option value="open">Waiting ({count("OPEN", "ACKNOWLEDGED", "INVESTIGATING")})</option><option value="RESOLVED">Resolved ({count("RESOLVED")})</option><option value="DISMISSED">Dismissed ({count("DISMISSED")})</option><option value="all">All</option></select>
      {rights.configure && <Button size="sm" variant="outline" leftIcon={<Settings2 className="h-3.5 w-3.5" />} onClick={() => setEditing(true)}>Rules</Button>}</>}>
      {!data ? (error ? <Problem text={error} retry={refresh} /> : <Loading />) : !data.ready ? <NotReady /> : data.alerts.length ? <ul className="space-y-3">{data.alerts.map((a) => <AlertCard key={a.id} alert={a} currency={currency} onReview={(alert, to) => (needsNote(to) ? setReview({ alert, to }) : void save(alert, to))} />)}</ul> : <Blank>No alerts here. A rule needs two weeks of records before it can tell what is unusual.</Blank>}
      {review && <BottomSheet eyebrow={review.alert.title} title={ACTIONS[review.to]} onClose={() => setReview(null)} footer={<Button className="w-full" isLoading={busy} disabled={!note.trim()} onClick={() => void save(review.alert, review.to, note.trim())}>{ACTIONS[review.to]}</Button>}>
        <Field label="What did you find?" required hint="Kept in the history of the alert.">{(props) => <textarea {...props} rows={3} maxLength={500} className={FIELD} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </BottomSheet>}
      {editing && <RulesSheet part="alerts" onClose={() => { setEditing(false); void refresh(); }} />}
    </Panel>
  );
}

export function Insights({ view }: { view: View }) {
  const { insights } = view.sheet.extra as { insights: Insight[] };
  return (
    <div className="space-y-4">
      <Notices items={view.sheet.notices} />
      <Panel title="What stands out" note={`${view.period.from} to ${view.period.to}, compared with the period before`}>
        {insights.length ? <ul className="divide-y divide-zinc-100">{insights.map((i) => { const Icon = ICONS[i.tone]; return <li key={i.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"><Icon aria-label={i.tone === "good" ? "Good news" : i.tone === "bad" ? "Look into this" : "For your information"} className={cn("mt-0.5 h-4 w-4 shrink-0", i.tone === "good" ? "text-emerald-600" : i.tone === "bad" ? "text-rose-600" : "text-zinc-500")} /><div className="min-w-0 flex-1 text-xs"><p className="font-semibold text-zinc-900">{i.text}</p><p className="mt-0.5 text-zinc-600">{i.detail}</p></div><Link href={i.href} className="inline-flex min-h-8 shrink-0 items-center gap-1 text-xs font-semibold text-amber-800 hover:underline dark:text-amber-400">View details<ArrowRight aria-hidden className="h-3 w-3" /></Link></li>; })}</ul> : <Blank>Nothing stands out in this period.</Blank>}
      </Panel>
      <Alerts currency={view.currency} />
    </div>
  );
}
