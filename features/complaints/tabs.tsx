"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Flag, Gauge, HeartHandshake, Hourglass, Repeat, Search, ShieldAlert, Timer, UserCheck, Wallet, type LucideIcon } from "lucide-react";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { Button } from "@/components/ui/Button";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { useToast } from "@/components/ui/ToastProvider";
import { COMPLAINT_PRIORITIES, COMPLAINT_SOURCES, COMPLAINT_WORKFLOW_STATUSES, complaintStatusLabel, isOpenComplaint } from "@/lib/cx/complaints";
import { SERVICE_ATTENTION_META } from "@/lib/cx/recognition";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import type { complaintAnalytics, complaintStats } from "@/services/cx/analytics.service";
import type { listComplaints } from "@/services/cx/complaint.service";
import type { listReturning, lookupCustomer } from "@/services/cx/recognition.service";
import type { listRecoveries } from "@/services/cx/recovery.service";
import { call, messageOf, useFetched, type Wire } from "./request";
import { Blank, CARD, CHANNEL_LABEL, duration, FIELD, Field, Loading, onDay, Pager, PriorityPill, Problem, SOURCE_LABEL, StatePill, StatusPill, Tag, when } from "./parts";

export type Listing = Wire<Awaited<ReturnType<typeof listComplaints>>>;
type Stats = Awaited<ReturnType<typeof complaintStats>>;
type Analytics = Awaited<ReturnType<typeof complaintAnalytics>>;
type Open = (id: string) => void;
export interface Range { start: string; end: string }

const percent = (value: number | null) => (value === null ? "–" : `${value}%`);
const H3 = "mb-3 flex items-center gap-1.5 text-sm font-bold text-zinc-900";

export function StatGrid({ currency }: { currency: string }) {
  const { data, error, refresh } = useFetched<Stats>("/api/cx/stats", TOPICS.complaints);
  if (error && !data) return <Problem text={error} retry={refresh} />;
  if (!data) return <Loading />;
  const cards: [string, string, LucideIcon][] = [
    ["Total Complaints", String(data.total), Flag], ["Open", String(data.open), Clock], ["Pending", String(data.pending), Hourglass],
    ["Under Investigation", String(data.investigating), Search], ["Resolved", String(data.resolved), CheckCircle2], ["Overdue", String(data.overdue), AlertTriangle],
    ["Critical", String(data.critical), ShieldAlert], ["Returning Customers Requiring Attention", String(data.customersNeedingAttention), UserCheck],
    ["Average Response Time", duration(data.averageResponseMinutes), Timer], ["Average Resolution Time", duration(data.averageResolutionMinutes), Gauge],
    ["Customer Recovery Rate", percent(data.recoveryRate), HeartHandshake], ["Total Compensation Cost", formatCurrency(data.compensationCost, currency), Wallet],
  ];
  return (
    <div className="motion-stagger grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
      {cards.map(([label, value, Icon]) => (
        <div key={label} className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs">
          <div className="flex items-start justify-between gap-1"><span className="text-[11px] font-medium text-zinc-500">{label}</span><Icon className="h-3.5 w-3.5 shrink-0 text-amber-500" /></div>
          <p className="mt-1 break-words text-lg font-bold text-zinc-900"><AnimatedCounter value={value} /></p>
        </div>
      ))}
    </div>
  );
}

export function OverviewTab({ currency, range, onOpen }: { currency: string; range: Range; onOpen: Open }) {
  const recent = useFetched<Listing>("/api/cx/complaints?size=6", TOPICS.complaints);
  const analytics = useFetched<Analytics>(`/api/cx/analytics?${new URLSearchParams({ ...range })}`, TOPICS.complaints);
  return (
    <div className="space-y-4">
      <StatGrid currency={currency} />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={CARD}>
          <h3 className={H3}><AlertTriangle className="h-4 w-4 text-amber-500" />Recurring dish issues</h3>
          {!analytics.data ? (analytics.error ? <Problem text={analytics.error} retry={analytics.refresh} /> : <Loading />) : !analytics.data.recurring.length ? <Blank>No dish has repeated complaints in this period.</Blank> : (
            <ul className="space-y-2">
              {analytics.data.recurring.map((dish) => (
                <li key={dish.name} className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs">
                  <div className="min-w-0"><p className="break-words font-bold text-zinc-900">{dish.name}</p><p className="text-[11px] text-zinc-600">{dish.complaints} complaints from {dish.orders} orders</p></div>
                  <span className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-bold text-white">{percent(dish.rate)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={CARD}>
          <h3 className={H3}><Flag className="h-4 w-4 text-amber-500" />Recent complaints</h3>
          {!recent.data ? (recent.error ? <Problem text={recent.error} retry={recent.refresh} /> : <Loading />) : !recent.data.rows.length ? <Blank>No complaints yet.</Blank> : (
            <div className="space-y-2">
              {recent.data.rows.map((c) => (
                <button key={c.id} type="button" onClick={() => onOpen(c.id)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-zinc-100 p-2.5 text-left text-xs hover:border-amber-300 cursor-pointer">
                  <span className="min-w-0"><span className="block break-words font-semibold text-zinc-900">{c.title}</span><span className="text-[11px] text-zinc-500">{nameOf(c)} · {c.category}</span></span>
                  <PriorityPill value={c.priority} />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const nameOf = (c: Listing["rows"][number]) => c.customer?.name ?? c.contactName ?? "Unidentified Guest";

const VIEWS: [string, string][] = [["", "All"], ["open", "Open"], ["overdue", "Overdue"], ["imported", "Imported, not active"], ["archived", "Archived"]];

export function ListTab({ filters, setFilters, onOpen }: { filters: Record<string, string>; setFilters: (filters: Record<string, string>) => void; onOpen: Open }) {
  const [page, setPage] = useState(1);
  const params = Object.fromEntries(Object.entries({ ...filters, page: String(page) }).filter(([, v]) => v));
  const { data, error, refresh } = useFetched<Listing>(`/api/cx/complaints?${new URLSearchParams(params)}`, TOPICS.complaints);
  const [kept, setKept] = useState(data);
  // Keeps the last rows on screen while the next search loads.
  if (data && data !== kept) setKept(data);
  const list = data ?? kept;
  const set = (key: string) => (event: { target: { value: string } }) => { setFilters({ ...filters, [key]: event.target.value }); setPage(1); };
  const select = (key: string, label: string, options: [string, string][]) => (
    <select aria-label={label} value={filters[key] ?? ""} onChange={set(key)} className={cn(FIELD, "w-auto max-w-full")}><option value="">{label}</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>
  );
  const labels = (values: string[]): [string, string][] => values.map((v) => [v, complaintStatusLabel(v)]);
  return (
    <section className={cn(CARD, "space-y-3")}>
      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-48 flex-1"><Search className="pointer-events-none absolute left-3 top-3 h-3.5 w-3.5 text-zinc-400" /><input type="search" value={filters.search ?? ""} onChange={set("search")} aria-label="Search complaints" placeholder="Search reference, dish, customer, phone..." className={cn(FIELD, "pl-8")} /></label>
        {select("status", "All statuses", labels(COMPLAINT_WORKFLOW_STATUSES))}
        {select("priority", "All priorities", labels(COMPLAINT_PRIORITIES))}
        {select("source", "All sources", COMPLAINT_SOURCES.map((s) => [s, SOURCE_LABEL[s]]))}
        {select("category", "All categories", (list?.categories ?? []).flatMap((g) => g.items.map((c): [string, string] => [c, c])))}
        {select("assignedToId", "Anyone", (list?.staff ?? []).map((s) => [s.id, s.name]))}
      </div>
      <div className="flex flex-wrap gap-1.5">{VIEWS.map(([value, label]) => <button key={value} type="button" aria-pressed={(filters.view ?? "") === value} onClick={() => set("view")({ target: { value } })} className={cn("min-h-8 rounded-full border px-3 text-[11px] font-semibold cursor-pointer", (filters.view ?? "") === value ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50")}>{label}</button>)}</div>
      {error && <Problem text={error} retry={refresh} />}
      {!list ? !error && <Loading /> : !list.rows.length ? <Blank>No complaints match.</Blank> : (
        <>
          <ul className="space-y-2 md:hidden">
            {list.rows.map((c) => (
              <li key={c.id}><button type="button" onClick={() => onOpen(c.id)} className="w-full rounded-xl border border-zinc-200 p-3 text-left text-xs hover:border-amber-300 cursor-pointer">
                <span className="flex flex-wrap items-center gap-1.5"><StatusPill value={c.status} /><PriorityPill value={c.priority} />{c.escalation !== "NONE" && <Tag>To {c.escalation.toLowerCase()}</Tag>}</span>
                <span className="mt-1.5 block break-words font-semibold text-zinc-900">{c.title}</span>
                <span className="block text-[11px] text-zinc-500">{c.reference} · {nameOf(c)} · <TimeAgo date={c.createdAt} /></span>
              </button></li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-zinc-100 text-[11px] uppercase text-zinc-500">{["Reference", "Issue", "Guest", "Priority", "Status", "Due", "Received"].map((h) => <th key={h} className="py-2 pr-3">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-zinc-100">
                {list.rows.map((c) => (
                  <tr key={c.id} onClick={() => onOpen(c.id)} className="cursor-pointer hover:bg-zinc-50">
                    <td className="py-2.5 pr-3"><button type="button" className="font-mono font-semibold underline-offset-2 hover:underline cursor-pointer">{c.reference}</button></td>
                    <td className="max-w-64 py-2.5 pr-3"><p className="break-words font-semibold text-zinc-900">{c.title}</p><p className="text-[11px] text-zinc-500">{[c.category, c.dishName, SOURCE_LABEL[c.source]].filter(Boolean).join(" · ")}</p></td>
                    <td className="py-2.5 pr-3">{nameOf(c)}</td>
                    <td className="py-2.5 pr-3"><PriorityPill value={c.priority} /></td>
                    <td className="py-2.5 pr-3"><StatusPill value={c.status} />{c.escalation !== "NONE" && <span className="ml-1"><Tag>To {c.escalation.toLowerCase()}</Tag></span>}</td>
                    <td className={cn("py-2.5 pr-3", isOpenComplaint(c.status) && c.dueAt && new Date(c.dueAt) < new Date() ? "font-bold text-rose-700" : "text-zinc-500")}>{isOpenComplaint(c.status) && c.dueAt ? when(c.dueAt) : "–"}</td>
                    <td className="py-2.5 text-zinc-500"><TimeAgo date={c.createdAt} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} size={20} total={list.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}

type Returning = Wire<Awaited<ReturnType<typeof listReturning>>>;
type Lookup = Awaited<ReturnType<typeof lookupCustomer>>;

export function ReturningTab({ mayManage }: { mayManage: boolean }) {
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const { data, error, refresh } = useFetched<Returning>(`/api/cx/returning?page=${page}`, TOPICS.attention);
  const [contact, setContact] = useState("");
  const [found, setFound] = useState<Lookup | null>(null);

  const act = async (id: string, body: object, done: string) => {
    try {
      await call(`/api/cx/recognition/${id}`, "PATCH", body);
      toast({ variant: "success", title: done });
    } catch (problem) {
      toast({ variant: "error", title: messageOf(problem) });
    }
    await refresh();
  };
  return (
    <div className="space-y-4">
      <section className={cn(CARD, "space-y-3")}>
        <h3 className={H3}><UserCheck className="h-4 w-4 text-amber-500" />Check a customer</h3>
        <form className="flex items-end gap-2" onSubmit={async (event) => {
          event.preventDefault();
          try {
            setFound(await call<Lookup>(`/api/cx/recognition?${new URLSearchParams({ [contact.includes("@") ? "email" : "phone"]: contact.trim() })}`));
          } catch (problem) {
            toast({ variant: "error", title: messageOf(problem) });
          }
        }}>
          <Field label="Phone or email" hint="Names are never used to recognise someone." className="flex-1">{(p) => <input {...p} required value={contact} onChange={(event) => setContact(event.target.value)} placeholder="0300 1234567" className={FIELD} />}</Field>
          <Button type="submit" className="mb-5 h-10">Check</Button>
        </form>
        {found && !found.customers.length && <p className="text-xs text-zinc-500">No customer has these details.</p>}
        {found?.customers.map((c) => (
          <div key={c.id} className="rounded-xl border border-zinc-200 p-3 text-xs">
            <p className="flex flex-wrap items-center justify-between gap-2"><Link href={`/dashboard/customers?customer=${c.id}`} className="font-semibold underline">{c.name ?? "No name"}</Link><StatePill value={c.state} /></p>
            <p className="mt-1 text-zinc-600">{c.steps.join(" ") || SERVICE_ATTENTION_META[c.state].guidance}</p>
          </div>
        ))}
        {found && found.customers.length > 1 && <p className="text-xs font-semibold text-orange-800">Several customers share these details. Ask who this is before using any history.</p>}
      </section>
      <section className={cn(CARD, "space-y-2")}>
        <h3 className={H3}><Repeat className="h-4 w-4 text-amber-500" />Customers who came back after a complaint</h3>
        {error && <Problem text={error} retry={refresh} />}
        {!data ? !error && <Loading /> : !data.rows.length ? <Blank>No customer with a complaint has come back yet.</Blank> : data.rows.map((r) => (
          <article key={r.id} className="rounded-xl border border-zinc-200 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-zinc-900">{r.customer ? <Link className="underline" href={`/dashboard/customers?customer=${r.customer.id}`}>{r.customer.name ?? r.label ?? "No name"}</Link> : (r.label ?? "Guest")} <span className="font-normal text-zinc-500">{CHANNEL_LABEL[r.channel]} · {when(r.createdAt)}</span></p>
              {r.state ? <StatePill value={r.state} /> : <Tag>Not confirmed</Tag>}
            </div>
            {r.issues.length > 0 && <p className="mt-1 text-zinc-600">Earlier issue: {r.issues.join(", ")}</p>}
            {r.confidence === "UNCERTAIN" && (
              <div className="mt-2 rounded-lg bg-orange-50 p-2 text-orange-900">
                <p>The contact details match, but nobody has proved who this is. Ask the guest, then choose.</p>
                {mayManage && <div className="mt-2 flex flex-wrap gap-1.5">{r.candidates.map((c) => <Button key={c.id} size="sm" variant="outline" onClick={() => void act(r.id, { action: "confirm", customerId: c.id }, "Customer confirmed")}>It is {c.name ?? c.phone ?? c.email}</Button>)}<Button size="sm" variant="outline" onClick={() => void act(r.id, { action: "confirm", customerId: null }, "Not linked")}>Someone else</Button></div>}
              </div>
            )}
            {r.acknowledgedAt ? <p className="mt-1 text-[11px] text-emerald-700">Seen by {r.acknowledgedBy}, {when(r.acknowledgedAt)}</p> : r.state && r.state !== "NORMAL" && <Button size="sm" variant="outline" className="mt-2" onClick={() => void act(r.id, { action: "acknowledge" }, "Acknowledged")}>Acknowledge</Button>}
          </article>
        ))}
        <Pager page={page} size={20} total={data?.total ?? 0} onPage={setPage} />
      </section>
    </div>
  );
}

export function FollowUpsTab({ onOpen }: { onOpen: Open }) {
  const { data, error, refresh } = useFetched<Listing>("/api/cx/complaints?view=followUps&size=100", TOPICS.complaints);
  const rows = data?.rows.filter((c) => c.followUps[0]).sort((a, b) => a.followUps[0].dueAt.localeCompare(b.followUps[0].dueAt));
  return (
    <section className={CARD}>
      <h3 className={H3}><CalendarClock className="h-4 w-4 text-amber-500" />Follow-ups to do{rows ? ` (${rows.length})` : ""}</h3>
      {error && <Problem text={error} retry={refresh} />}
      {!rows ? !error && <Loading /> : !rows.length ? <Blank>Nothing to follow up. A follow-up is planned when a complaint is resolved.</Blank> : (
        <ul className="space-y-2">
          {rows.map((c) => {
            const late = new Date(c.followUps[0].dueAt) < new Date();
            return (
              <li key={c.id}><button type="button" onClick={() => onOpen(c.id)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 p-3 text-left text-xs hover:border-amber-300 cursor-pointer">
                <span className="min-w-0"><b className="block break-words text-zinc-900">{nameOf(c)} · {c.title}</b><span className="text-[11px] text-zinc-500">{c.reference}{data?.staff.find((s) => s.id === c.followUps[0].assignedToId)?.name && ` · ${data.staff.find((s) => s.id === c.followUps[0].assignedToId)!.name}`}</span></span>
                <span className={cn("rounded-full px-2.5 py-0.5 text-[10px] font-bold", late ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800")}>{late ? "Overdue" : "Due"} {when(c.followUps[0].dueAt)}</span>
              </button></li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function RecoveryTab({ currency, onOpen }: { currency: string; onOpen: Open }) {
  const { data, error, refresh } = useFetched<Wire<Awaited<ReturnType<typeof listRecoveries>>>>("/api/cx/recoveries", TOPICS.complaints);
  const [waiting, setWaiting] = useState(false);
  const rows = data?.rows.filter((r) => !waiting || r.status === "PENDING");
  return (
    <section className={CARD}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className={cn(H3, "mb-0")}><HeartHandshake className="h-4 w-4 text-amber-500" />Service recovery</h3>
        <label className="flex min-h-8 cursor-pointer items-center gap-1.5 text-xs text-zinc-600"><input type="checkbox" checked={waiting} onChange={(event) => setWaiting(event.target.checked)} className="accent-amber-600" />Waiting for approval only</label>
      </div>
      {error && <Problem text={error} retry={refresh} />}
      {!rows ? !error && <Loading /> : !rows.length ? <Blank>{waiting ? "Nothing is waiting for approval." : "Open a complaint to offer an apology, a free dish, a discount or a refund."}</Blank> : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id}><button type="button" disabled={!r.complaintId} onClick={() => r.complaintId && onOpen(r.complaintId)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 p-3 text-left text-xs enabled:hover:border-amber-300 enabled:cursor-pointer">
              <span className="min-w-0"><b className="block text-zinc-900">{r.label}</b><span className="break-words text-[11px] text-zinc-500">{[r.reference, r.title, r.reason, onDay(r.createdAt)].filter(Boolean).join(" · ")}</span></span>
              <span className="flex items-center gap-2">{r.value > 0 && <b>{formatCurrency(r.value, currency)}</b>}<Tag>{complaintStatusLabel(r.status)}</Tag></span>
            </button></li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Counts beside the orders they came from, with a bar for quick comparison. */
function Breakdown({ title, rows }: { title: string; rows: Analytics["dishes"] }) {
  const compare = (row: Analytics["dishes"][number]) => row.rate ?? row.complaints;
  const most = Math.max(...rows.map(compare), 0.01);
  return (
    <section className={CARD}>
      <h3 className={H3}>{title}</h3>
      {!rows.length ? <p className="text-xs text-zinc-500">No complaints in this period.</p> : (
        <ul className="space-y-2.5 text-xs">
          {rows.slice(0, 8).map((row) => (
            <li key={row.name}>
              <p className="flex justify-between gap-3"><span className="min-w-0 break-words font-medium text-zinc-800">{/^[A-Z_]+$/.test(row.name) ? complaintStatusLabel(row.name) : row.name}</span><span className="shrink-0 text-zinc-600"><b>{row.complaints}</b>{row.orders !== null && ` of ${row.orders} orders · ${percent(row.rate)}`}</span></p>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100"><div className="motion-fill h-full rounded-full bg-amber-500" style={{ width: `${(compare(row) / most) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function AnalyticsTab({ range }: { range: Range }) {
  const { data, error, refresh } = useFetched<Analytics>(`/api/cx/analytics?${new URLSearchParams({ ...range })}`, TOPICS.complaints);
  if (error && !data) return <Problem text={error} retry={refresh} />;
  if (!data) return <Loading />;
  const { totals } = data;
  const cards: [string, string, string][] = [
    ["Complaint rate", percent(totals.rate), `${totals.complaints} from ${totals.orders} orders`], ["Delivery complaint rate", percent(totals.deliveryRate), "of delivery orders"],
    ["Repeat complaints", percent(totals.repeatRate), "of customers who complained"], ["Came back afterwards", percent(totals.returnRate), "of customers who complained"],
    ["Resolution rate", percent(totals.resolutionRate), "of complaints"], ["Recovery success", percent(totals.recoveryRate), "of answered follow-ups"],
  ];
  const peak = Math.max(1, ...data.days.map((d) => d.complaints));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">{cards.map(([label, value, note]) => <div key={label} className="rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs"><p className="text-[11px] font-medium text-zinc-500">{label}</p><p className="mt-1 text-lg font-bold text-zinc-900">{value}</p><p className="text-[11px] text-zinc-500">{note}</p></div>)}</div>
      <section className={CARD}>
        <h3 className={H3}>Complaints by day</h3>
        {!data.days.length ? <p className="text-xs text-zinc-500">No complaints in this period.</p> : (
          <ol className="flex h-28 items-end gap-1 overflow-x-auto">{data.days.map((d) => <li key={d.day} title={`${onDay(d.day)}: ${d.complaints}`} className="flex h-full min-w-5 max-w-10 flex-1 flex-col items-center justify-end text-[10px] text-zinc-600"><span>{d.complaints}</span><div className="w-full rounded-t bg-amber-500" style={{ height: `${(d.complaints / peak) * 70}%` }} /><span>{d.day.slice(8)}</span></li>)}</ol>
        )}
      </section>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Breakdown title="By dish" rows={data.dishes} /><Breakdown title="By category" rows={data.categories} /><Breakdown title="By kitchen station" rows={data.stations} />
        <Breakdown title="By zone" rows={data.zones} /><Breakdown title="By channel" rows={data.channels} /><Breakdown title="By time of day" rows={data.periods} />
        <Breakdown title="Satisfaction after follow-up" rows={data.satisfaction} />
      </div>
    </div>
  );
}
