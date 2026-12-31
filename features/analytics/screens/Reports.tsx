"use client";

import React, { useState } from "react";
import { Copy, Pause, Pencil, Play, Plus, Send, Trash2 } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { DIMENSIONS } from "@/lib/analytics/builder";
import { FREQUENCIES, REPORT_CHANNELS, type Frequency, type ReportChannel } from "@/lib/analytics/schedule";
import { WEEKDAYS } from "@/lib/analytics/sums";
import { TOPICS } from "@/lib/realtime/topics";
import type { Result } from "@/services/analytics/schedules.service";
import type { SavedReportView } from "@/services/analytics/reports.service";
import { Blank, Check, Chips, downloadExport, Field, FIELD, flip, Loading, NotReady, Panel, periodName, Pill, Problem, useAnalytics, useChange, usePage } from "../shared";
import { TableView } from "../SheetView";

const when = (at: string | null, timeZone?: string) => (at ? new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone }) : "—");

/** A delete button that asks once more in place. */
function Remove({ label, busy, onConfirm }: { label: string; busy: boolean; onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? <Button size="sm" variant="danger" isLoading={busy} onClick={() => { setSure(false); onConfirm(); }}>Delete it?</Button> : <Button size="sm" variant="ghost" aria-label={`Delete ${label}`} leftIcon={<Trash2 className="h-3 w-3" />} onClick={() => setSure(true)}>Delete</Button>;
}

export function SavedReports() {
  const { go } = usePage();
  const { data, error, refresh } = useAnalytics<{ ready: boolean; reports: SavedReportView[] }>("reports", {}, TOPICS.savedReports);
  const { busy, send, run } = useChange(refresh);
  const [search, setSearch] = useState("");
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  if (!data.ready) return <NotReady />;
  const shown = data.reports.filter((r) => `${r.name} ${r.data}`.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <Panel title="Saved reports" note="Your own reports and those shared with you. A report about data your role may not see is not listed." actions={<Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => go({ tab: null, report: null })}>New report</Button>}>
      {!data.reports.length ? <Blank>Nothing saved yet. Build a report and save it to find it here.</Blank> : <>
        <input type="search" aria-label="Search saved reports" placeholder="Search saved reports" className={FIELD} value={search} onChange={(e) => setSearch(e.target.value)} />
        <ul className="mt-2 divide-y divide-zinc-100">{shown.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
          <div className="min-w-0"><p className="flex flex-wrap items-center gap-1.5 font-bold break-words text-zinc-900">{r.name}{r.shared && <Pill tone="info">Shared</Pill>}</p><p className="text-zinc-500">{r.data} by {DIMENSIONS[r.definition.dimension].toLowerCase()}, {periodName(r.definition.period.key).toLowerCase()}{r.by ? `, by ${r.by}` : ""}</p></div>
          <div className="flex flex-wrap gap-1.5"><Button size="sm" onClick={() => go({ tab: null, report: r.id })}>Open</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => downloadExport({ format: "pdf", id: r.id }))}>PDF</Button><Button size="sm" variant="outline" disabled={busy} leftIcon={<Copy className="h-3 w-3" />} onClick={() => void send("reports", "duplicate", { id: r.id }, "Copied")}>Duplicate</Button>{r.own && <Remove label={r.name} busy={busy} onConfirm={() => void send("reports", "remove", { id: r.id }, "Report deleted")} />}</div>
        </li>)}{!shown.length && <li className="py-6 text-center text-xs text-zinc-500">No report has this name.</li>}</ul>
      </>}
    </Panel>
  );
}

interface Schedule { id: string; name: string; frequency: Frequency; hour: number; weekday: number; monthDay: number; sections: string[]; channels: ReportChannel[]; recipientIds: string[]; active: boolean; pausedReason: string | null; nextRunAt: string | null; by: string }
interface Run { id: string; scheduleId: string; from: string; to: string; status: string; attempts: number; error: string | null; nextTryAt: string | null; at: string; results: Result[] }
interface Person { id: string; name: string; role: string; email: string; phone: boolean; sections: string[] }
interface Data { ready: boolean; me: string; schedules: Schedule[]; runs: Run[]; sections: { key: string; label: string; group: string }[]; people: Person[] }
type Draft = Omit<Schedule, "id" | "active" | "pausedReason" | "nextRunAt" | "by"> & { id?: string };

const RUN: Record<string, [string, "good" | "bad" | "wait" | "info" | "plain"]> = { PENDING: ["Waiting", "info"], RUNNING: ["Sending", "info"], RETRY: ["Will try again", "wait"], SENT: ["Sent", "good"], PARTLY: ["Partly sent", "wait"], FAILED: ["Failed", "bad"], SKIPPED: ["Not sent", "plain"], CANCELLED: ["Cancelled", "plain"] };
const STATE: Record<string, string> = { SENDING: "Sending", SENT: "Sent", FAILED: "Failed", SKIPPED: "Not sent", UNCLEAR: "Not certain" };
const timing = (s: Pick<Draft, "frequency" | "hour" | "weekday" | "monthDay">) => `${FREQUENCIES[s.frequency]}${s.frequency === "WEEKLY" ? ` on ${WEEKDAYS[s.weekday]}` : s.frequency === "MONTHLY" ? ` on day ${s.monthDay}` : ""} at ${String(s.hour).padStart(2, "0")}:00`;

function ScheduleForm({ data, draft, set, onClose, onSave, busy }: { data: Data; draft: Draft; set: (change: Partial<Draft>) => void; onClose: () => void; onSave: () => void; busy: boolean }) {
  const blind = data.people.filter((p) => draft.sections.length > 0 && draft.recipientIds.includes(p.id) && !draft.sections.some((s) => s.startsWith("report:") || p.sections.includes(s)));
  const phoneless = draft.channels.includes("WHATSAPP") ? data.people.filter((p) => draft.recipientIds.includes(p.id) && !p.phone) : [];
  return (
    <BottomSheet wide title={draft.id ? "Edit schedule" : "New scheduled report"} onClose={onClose} footer={<Button className="w-full" isLoading={busy} disabled={!draft.name.trim() || !draft.sections.length || !draft.channels.length || !draft.recipientIds.length} onClick={onSave}>Save</Button>}>
      <div className="space-y-4">
        <Field label="Name" required>{(p) => <input {...p} className={FIELD} maxLength={80} value={draft.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="How often" hint={draft.frequency === "DAILY" ? "About the day before" : draft.frequency === "WEEKLY" ? "About the last full week, Monday to Sunday" : "About the month before"}>{(p) => <select {...p} className={FIELD} value={draft.frequency} onChange={(e) => set({ frequency: e.target.value as Frequency })}>{Object.entries(FREQUENCIES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Field>
          {draft.frequency === "WEEKLY" && <Field label="Day">{(p) => <select {...p} className={FIELD} value={draft.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{WEEKDAYS[d]}</option>)}</select>}</Field>}
          {draft.frequency === "MONTHLY" && <Field label="Day of the month" hint="A shorter month uses its last day">{(p) => <select {...p} className={FIELD} value={draft.monthDay} onChange={(e) => set({ monthDay: Number(e.target.value) })}>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>}</Field>}
          <Field label="Not before">{(p) => <select {...p} className={FIELD} value={draft.hour} onChange={(e) => set({ hour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}</select>}</Field>
        </div>
        <fieldset><legend className="text-xs font-semibold text-zinc-700">What to send (up to eight)</legend><div className="mt-1 max-h-56 overflow-y-auto rounded-xl border border-zinc-200 px-3">{[...Map.groupBy(data.sections, (s) => s.group)].map(([group, list]) => <div key={group} className="border-b border-zinc-100 py-2 last:border-0"><p className="text-[11px] font-bold text-zinc-500">{group}</p><div className="grid gap-x-3 sm:grid-cols-2">{list.map((s) => <Check key={s.key} label={s.label} disabled={!draft.sections.includes(s.key) && draft.sections.length >= 8} checked={draft.sections.includes(s.key)} onChange={() => set({ sections: flip(draft.sections, s.key) })} />)}</div></div>)}</div></fieldset>
        <Chips label="How to send it" options={Object.entries(REPORT_CHANNELS) as [ReportChannel, string][]} value={draft.channels} onChange={(channels) => set({ channels })} hint="WhatsApp sends the main figures and a link, without a file. A free text arrives only if the person wrote to the restaurant's number in the last 24 hours." />
        <fieldset><legend className="text-xs font-semibold text-zinc-700">Who gets it</legend><div className="mt-1 max-h-48 overflow-y-auto rounded-xl border border-zinc-200 px-3">{data.people.map((p) => <Check key={p.id} label={`${p.name} (${p.role})`} hint={p.email} checked={draft.recipientIds.includes(p.id)} onChange={() => set({ recipientIds: flip(draft.recipientIds, p.id) })} />)}</div><p className="mt-1 text-[11px] text-zinc-500">Each person gets only the parts their own role may see, checked again every time.</p></fieldset>
        {[...blind.map((p) => `${p.name} may not see any of the chosen reports.`), ...phoneless.map((p) => `${p.name} has no phone number for WhatsApp.`)].map((t) => <p key={t} className="text-xs font-semibold text-amber-800 dark:text-amber-400">{t}</p>)}
      </div>
    </BottomSheet>
  );
}

export function Schedules() {
  const { data: raw, error, refresh } = useAnalytics<Data>("schedules", {}, TOPICS.reportSchedules);
  const data = raw as Data | null;
  const { busy, send } = useChange(refresh);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  if (!data.ready) return <NotReady />;
  const label = (key: string) => data.sections.find((s) => s.key === key)?.label ?? "A report you may not open";
  const person = (id: string) => data.people.find((p) => p.id === id)?.name ?? "Someone who can no longer receive it";
  return (
    <div className="space-y-4">
      <Panel title="Scheduled reports" note="Sent soon after the chosen hour while someone has the app open, or by the daily job at the latest. Each period is sent once." actions={<Button size="sm" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setDraft({ name: "", frequency: "DAILY", hour: 8, weekday: 1, monthDay: 1, sections: ["overview.dashboard"], channels: ["EMAIL"], recipientIds: data.people.some((p) => p.id === data.me) ? [data.me] : [] })}>New schedule</Button>}>
        {!data.schedules.length ? <Blank>No scheduled reports yet.</Blank> : <ul className="divide-y divide-zinc-100">{data.schedules.map((s) => <li key={s.id} className="space-y-1.5 py-3 text-xs first:pt-0">
          <p className="flex flex-wrap items-center gap-1.5 font-bold text-zinc-900"><span className="break-words">{s.name}</span><Pill tone={s.active ? "good" : "plain"}>{s.active ? "On" : "Paused"}</Pill></p>
          <p className="text-zinc-600">{timing(s)}. {s.sections.map(label).join(", ")}. By {s.channels.map((c) => REPORT_CHANNELS[c].toLowerCase()).join(" and ")} to {s.recipientIds.map(person).join(", ")}.</p>
          <p className="text-zinc-500">{s.active ? `Next: ${when(s.nextRunAt)}` : (s.pausedReason ?? "Paused by hand")}</p>
          <div className="flex flex-wrap gap-1.5"><Button size="sm" variant="outline" leftIcon={<Pencil className="h-3 w-3" />} onClick={() => setDraft({ id: s.id, name: s.name, frequency: s.frequency, hour: s.hour, weekday: s.weekday, monthDay: s.monthDay, sections: s.sections, channels: s.channels, recipientIds: s.recipientIds })}>Edit</Button><Button size="sm" variant="outline" disabled={busy} leftIcon={s.active ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />} onClick={() => void send("schedules", "pause", { id: s.id, active: !s.active }, s.active ? "Paused" : "Switched on")}>{s.active ? "Pause" : "Switch on"}</Button><Button size="sm" variant="outline" disabled={busy} leftIcon={<Send className="h-3 w-3" />} onClick={() => void send("schedules", "test", { id: s.id }, "Test sent to your email")}>Send me a test</Button><Remove label={s.name} busy={busy} onConfirm={() => void send("schedules", "remove", { id: s.id }, "Schedule deleted")} /></div>
        </li>)}</ul>}
      </Panel>
      <Panel title="Sent reports">
        {!data.runs.length ? <Blank>Nothing has been sent yet.</Blank> : <ul className="divide-y divide-zinc-100">{data.runs.map((r) => { const [text, tone] = RUN[r.status] ?? [r.status, "plain"]; return <li key={r.id} className="py-2 text-xs"><button type="button" aria-expanded={shown === r.id} onClick={() => setShown(shown === r.id ? null : r.id)} className="flex min-h-9 w-full cursor-pointer flex-wrap items-center justify-between gap-2 text-left"><span className="min-w-0"><b className="text-zinc-900">{data.schedules.find((s) => s.id === r.scheduleId)?.name}</b> <span className="text-zinc-500">{r.from === r.to ? r.from : `${r.from} to ${r.to}`}, {when(r.at)}</span></span><Pill tone={tone}>{text}</Pill></button>
          {shown === r.id && <ul className="space-y-1 pb-1 pl-3 text-zinc-600">{r.results.map((x, i) => <li key={i}>{x.name}, {REPORT_CHANNELS[x.channel]}: <b>{STATE[x.state]}</b>{x.note ? `. ${x.note}` : ""}</li>)}{r.error && <li>{r.error}</li>}{r.nextTryAt && <li>Next try: {when(r.nextTryAt)} (try {r.attempts + 1} of 4)</li>}</ul>}</li>; })}</ul>}
      </Panel>
      {draft && <ScheduleForm data={data} draft={draft} set={(c) => setDraft({ ...draft, ...c })} busy={busy} onClose={() => setDraft(null)} onSave={async () => { if (await send("schedules", "save", { ...draft, name: draft.name.trim() }, "Schedule saved")) setDraft(null); }} />}
    </div>
  );
}

interface Export { id: string; report: string; format: string; periodFrom: string; periodTo: string; rows: number; userName: string; createdAt: string }
export function ExportHistory() {
  const { data, error, refresh } = useAnalytics<{ ready: boolean; exports: Export[] }>("exports", {}, []);
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  if (!data.ready) return <NotReady />;
  return <Panel title="Export history" note="Who downloaded which report. The files are not kept; download a report again to get today's figures."><TableView currency="" table={{ id: "exports", title: "Export history", empty: "Nothing has been downloaded yet.", columns: [{ key: "at", label: "Time", unit: "TEXT" }, { key: "report", label: "Report", unit: "TEXT" }, { key: "format", label: "File", unit: "TEXT" }, { key: "dates", label: "Dates", unit: "TEXT" }, { key: "rows", label: "Lines", unit: "NUMBER" }, { key: "by", label: "By", unit: "TEXT" }], rows: data.exports.map((e) => ({ id: e.id, at: when(e.createdAt), report: e.report, format: e.format === "xlsx" ? "Excel" : e.format.toUpperCase(), dates: `${e.periodFrom} to ${e.periodTo}`, rows: e.rows, by: e.userName })) }} /></Panel>;
}
