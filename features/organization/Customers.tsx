"use client";

import React, { useState } from "react";
import { Gift } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useUrlState } from "@/components/ui/UrlTabs";
import { Panel, Pill } from "@/features/analytics/shared";
import { Pager } from "@/features/complaints/parts";
import { useFetched } from "@/features/complaints/request";
import { FormModal, type FormSpec } from "@/features/inventory/FormModal";
import { label, PageShell, Stat } from "@/features/inventory/parts";
import { TOPICS } from "@/lib/realtime/topics";
import { formatCurrency } from "@/lib/utils";
import type { customersResource } from "@/services/organization/customers.service";
import { at, day, ORG_API, useOffice, type Read, type ScreenProps } from "./shared";

type All = Read<typeof customersResource>;
type Directory = Extract<All, { rows: unknown }>;
type Profile = Extract<All, { feedback: unknown }>;
type Run = (action: string, input: unknown, done?: string) => Promise<boolean>;
const PAGE = 25;
const SHOW = { ALL: "Everybody", SEVERAL: "Visited several branches", REPEAT: "Came back" } as const;
const SORT = { RECENT: "Last visit", SPENT: "Spent most", VISITS: "Most visits" } as const;
const PROOF: Record<string, string> = { PHONE: "same proven phone", EMAIL: "same proven email", STAFF: "joined by staff" };
const BOX = "h-9 max-w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs";

function Person({ id, currency, mayGive, run, onClose }: { id: string; currency: string; mayGive: boolean; run: Run; onClose: () => void }) {
  const { data, error, refresh } = useFetched<Profile>(`${ORG_API}/customers?person=${encodeURIComponent(id)}`, TOPICS.organization);
  const [form, setForm] = useState<FormSpec | null>(null);
  const money = (value: number) => formatCurrency(value, currency);
  const give = () => {
    const requestId = crypto.randomUUID();
    setForm({
      title: "Give a voucher", description: "For a guest who had a bad visit, or as a thank you.", initial: { type: "FIXED", validDays: 30, minOrder: 0 }, submitLabel: "Give voucher",
      fields: [{ name: "name", label: "Name of the voucher", required: true }, { name: "type", label: "Kind", type: "select", required: true, options: [{ value: "FIXED", label: `Amount, ${currency}` }, { value: "PERCENT", label: "Percent" }] }, { name: "value", label: "Worth", type: "number", required: true }, { name: "minOrder", label: "Smallest order", type: "number" }, { name: "validDays", label: "Valid for days", type: "number", required: true }, { name: "reason", label: "Reason", required: true, wide: true }],
      onSubmit: (v) => run("give", { personId: id, requestId, ...v }, "Voucher given"),
    });
  };
  if (form) return <FormModal spec={form} onClose={() => setForm(null)} />;
  return (
    <Modal open onClose={onClose} size="xl" title={data?.name ?? "Customer"} description={data ? [data.phone, data.email].filter(Boolean).join(" · ") : undefined}>
      {!data ? <p role={error ? "alert" : "status"} className="text-xs text-zinc-600">{error ?? "Loading…"}</p> : <div className="space-y-4 text-xs">
        {mayGive && <Button size="sm" variant="outline" leftIcon={<Gift className="h-3.5 w-3.5" />} onClick={give}>Give a voucher</Button>}
        <div className="overflow-x-auto rounded-xl border border-zinc-200"><table className="w-full min-w-[40rem] text-left"><thead className="bg-zinc-50 text-zinc-500"><tr>{["Branch", "Visits", "Spent", "Last visit", "Points", "May be written to by", ""].map((h, i) => <th key={i} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-zinc-100">{data.branches.map((b) => <tr key={b.customerId}><th scope="row" className="px-3 py-2 font-semibold text-zinc-900">{b.name}{b.provedBy && <span className="block text-[11px] font-normal text-zinc-500">{PROOF[b.provedBy] ?? label(b.provedBy)}</span>}</th><td className="px-3">{b.visits}</td><td className="px-3">{money(b.spent)}</td><td className="px-3">{day(b.last)}</td><td className="px-3">{b.points}{b.member?.level && <span className="block text-zinc-500">{b.member.level}</span>}</td><td className="px-3">{b.consents.map(label).join(", ") || "Nothing allowed"}</td><td className="px-3">{data.branches.length > 1 && mayGive && <button type="button" className="cursor-pointer font-semibold text-rose-700 hover:underline" onClick={async () => { if (window.confirm("Show this record as another person again? Nothing is deleted.") && await run("separate", { customerId: b.customerId }, "Records separated")) { void refresh(); onClose(); } }}>Not the same person</button>}</td></tr>)}</tbody></table></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <section><h3 className="font-bold text-zinc-900">Likes</h3><p>{data.favourites.ordered.map((f) => `${f.name} (${f.quantity})`).join(", ") || "No orders yet"}</p>{data.favourites.saved.length > 0 && <p className="text-zinc-500">Saved: {data.favourites.saved.join(", ")}</p>}{[...data.preferences.allergies, ...data.preferences.diets].length > 0 && <p className="mt-1 font-semibold text-rose-700">{[...data.preferences.allergies, ...data.preferences.diets].map(label).join(", ")}</p>}</section>
          <section><h3 className="font-bold text-zinc-900">Feedback{data.feedback.average !== null && `, ${data.feedback.average.toFixed(1)} of 5`}</h3>{data.feedback.rows.length ? <ul className="max-h-40 space-y-1 overflow-y-auto">{data.feedback.rows.map((r) => <li key={r.id}>{r.rating} of 5, {r.branch}, {day(r.at)}{r.comment && <span className="block text-zinc-500">{r.comment}</span>}</li>)}</ul> : <p className="text-zinc-500">No reviews.</p>}</section>
        </div>
        {data.complaints.length > 0 && <section><h3 className="font-bold text-zinc-900">Complaints</h3><ul className="divide-y divide-zinc-100">{data.complaints.map((c) => <li key={c.id} className="py-1.5"><Pill tone={c.open ? "bad" : "good"}>{label(c.status)}</Pill> {label(c.category)}, {c.branch}, {day(c.at)}{c.later.map((l, i) => <span key={i} className="block text-zinc-500">{at(l.at)}: {l.message}</span>)}</li>)}</ul></section>}
        <section><h3 className="font-bold text-zinc-900">Last orders</h3>{data.orders.length ? <ul className="divide-y divide-zinc-100">{data.orders.map((o) => <li key={o.id} className="flex flex-wrap justify-between gap-2 py-1.5"><span>{o.number}, {o.branch}, {label(o.type)}</span><span>{money(o.total)}, {at(o.at)}</span></li>)}</ul> : <p className="text-zinc-500">No orders yet.</p>}</section>
      </div>}
    </Modal>
  );
}

export function CustomersScreen({ currency }: ScreenProps) {
  const { params, go } = useUrlState();
  const query = new URLSearchParams();
  for (const key of ["q", "branch", "show", "sort", "page"]) { const value = params.get(key); if (value) query.set(key, value); }
  const { data, error, stale, refresh, run } = useOffice<Directory>("customers", query.toString());
  const [find, setFind] = useState(params.get("q") ?? "");
  const person = params.get("person");
  const money = (value: number) => formatCurrency(value, currency);
  return (
    <PageShell title="Customers of All Branches" description={data?.shared === false ? "Each branch knows its own guests. Joining records is off." : "Guests are one person only when they proved the same contact in both branches"} onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}>
      {data && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat title="People" value={data.summary.people} /><Stat title="Visited several branches" value={data.summary.several} /><Stat title="Came back" value={data.summary.repeat} /><Stat title="Spent" value={money(data.summary.spent)} /></div>
        <form className="flex flex-wrap gap-2" role="search" onSubmit={(e) => { e.preventDefault(); go({ q: find.trim() || null, page: null }); }}>
          <input aria-label="Search customers" placeholder="Name, phone or email" value={find} onChange={(e) => setFind(e.target.value)} className="h-9 min-w-40 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm sm:max-w-xs" /><Button type="submit" size="sm" variant="outline">Search</Button>
          <select aria-label="Branch" className={BOX} value={params.get("branch") ?? ""} onChange={(e) => go({ branch: e.target.value || null, page: null })}><option value="">Every branch</option>{data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <select aria-label="Show" className={BOX} value={params.get("show") ?? "ALL"} onChange={(e) => go({ show: e.target.value === "ALL" ? null : e.target.value, page: null })}>{Object.entries(SHOW).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
          <select aria-label="Sort by" className={BOX} value={params.get("sort") ?? "RECENT"} onChange={(e) => go({ sort: e.target.value === "RECENT" ? null : e.target.value, page: null })}>{Object.entries(SORT).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </form>
        {data.rows.length ? <ul className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white shadow-xs">{data.rows.map((r) => <li key={r.id}><button type="button" onClick={() => go({ person: r.id })} className="grid w-full cursor-pointer gap-1 px-4 py-3 text-left text-xs hover:bg-zinc-50 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_5rem_8rem_7rem] sm:items-center sm:gap-3"><span className="min-w-0"><b className="block truncate text-sm text-zinc-900">{r.name ?? "No name"}</b><span className="block truncate text-zinc-500">{r.phone ?? r.email ?? "No contact"}</span></span><span className="min-w-0 truncate">{r.branches.join(", ")}</span><span>{r.orders} {r.orders === 1 ? "order" : "orders"}</span><span className="font-semibold tabular-nums">{money(r.spent)}</span><span className="text-zinc-500">{day(r.last)}</span></button></li>)}</ul> : <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">No customer matches.</p>}
        <Pager page={data.page} size={PAGE} total={data.total} onPage={(page) => go({ page: page > 1 ? String(page) : null })} />
        {data.duplicates.length > 0 && <Panel title="Maybe the same person" note="The contact is the same, but the guest did not prove it in every branch. Ask them before you join the records." actions={data.mayGive && <Button size="sm" variant="ghost" onClick={() => run("match", {}, "Looked again")}>Look again</Button>}><ul className="divide-y divide-zinc-100">{data.duplicates.map((d) => <li key={d.contact} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"><span><b>{d.contact}</b><span className="block text-zinc-500">{d.records.map((r) => `${r.name ?? "No name"}, ${r.branch}`).join(" · ")}</span></span>{data.mayGive && d.records.length > 1 && <Button size="sm" variant="outline" onClick={async () => { if (window.confirm("Join these records? Only do this when the guest confirmed it. You can separate them again.")) for (const other of d.records.slice(1)) if (!(await run("join", { first: d.records[0].id, second: other.id }, "Records joined"))) break; }}>Same person</Button>}</li>)}</ul></Panel>}
      </>}
      {person && data && <Person key={person} id={person} currency={currency} mayGive={data.mayGive} run={run} onClose={() => go({ person: null })} />}
    </PageShell>
  );
}
