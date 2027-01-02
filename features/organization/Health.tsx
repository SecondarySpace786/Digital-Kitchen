"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Panel, Pill } from "@/features/analytics/shared";
import { FormModal, type FormSpec } from "@/features/inventory/FormModal";
import { PageShell } from "@/features/inventory/parts";
import { HEALTH } from "@/lib/organization/health";
import type { healthResource } from "@/services/organization/health.service";
import { at, StatusPill, useOffice, type Read } from "./shared";

type Data = Read<typeof healthResource>;
const Fact = ({ name, value, bad }: { name: string; value: React.ReactNode; bad?: boolean }) => <div className="flex justify-between gap-3"><dt className="text-zinc-500">{name}</dt><dd className={`min-w-0 text-right break-words ${bad ? "font-bold text-rose-700" : "font-semibold text-zinc-900"}`}>{value}</dd></div>;

function BranchCard({ row }: { row: Data["rows"][number] }) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h2 className="truncate text-sm font-bold text-zinc-900">{row.name}</h2><p className="text-[11px] text-zinc-500">{[row.code, row.city].filter(Boolean).join(" · ")}</p></div><StatusPill list={HEALTH} value={row.state} /></div>
      <p className="mt-2 text-xs text-zinc-700">{row.why}</p>
      {row.simulated && <p className="mt-1"><Pill tone="wait">Simulated in the demo</Pill></p>}
      <dl className="mt-3 space-y-1 text-xs">
        <Fact name="Last contact" value={at(row.lastContactAt)} />
        {row.hub ? <><Fact name="Local Hub" value={`${row.hub.name}, ${row.hub.version}`} /><Fact name="Hub last heard" value={at(row.hub.lastSeenAt)} /><Fact name="Waiting to be sent" value={row.hub.pending} bad={row.hub.pending > 0} /><Fact name="Devices, as the Hub reported" value={`${row.hub.devicesOnline} of ${row.hub.devices}`} /><Fact name="Kitchen screens, as reported" value={row.hub.kitchensOnline} /></> : <Fact name="Local Hub" value="Not set up" />}
        <Fact name="Sales to decide" value={row.conflicts} bad={row.conflicts > 0} />
        <Fact name="On shift" value={row.onShift} /><Fact name="Open complaints" value={row.complaints} /><Fact name="Open transfers" value={row.transfers} />
        <Fact name="Low or out of stock" value={`${row.lowStock} / ${row.outOfStock}`} bad={row.outOfStock > 0} />
      </dl>
      {row.stale && <p className="mt-3 rounded-lg bg-zinc-50 p-2 text-[11px] text-zinc-600">These figures are from the last contact. What happens there now is not known.</p>}
    </section>
  );
}

export function HealthScreen() {
  const { data, error, stale, refresh, run } = useOffice<Data>("health");
  const [form, setForm] = useState<FormSpec | null>(null);
  const limits = () => setForm({
    title: "When to raise an alert", initial: { ...data!.limits },
    fields: [
      { name: "quietMinutes", label: "Minutes without contact", type: "number", required: true, hint: "After this time a branch counts as not in contact." },
      { name: "waitingOperations", label: "Operations waiting in a Hub", type: "number", required: true, hint: "More than this raises an alert." },
      { name: "alerts", label: "Send alerts to head office", type: "checkbox", wide: true },
    ],
    onSubmit: (values) => run("limits", { ...values, alerts: !!values.alerts }, "Alert rules saved"),
  });
  return (
    <PageShell title="Branch Health" description={data ? `What the cloud last heard from each branch. Checked ${at(data.now)}.` : "What the cloud last heard from each branch"} onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}
      actions={data && <><Button size="sm" variant="outline" onClick={() => run("check", {}, "Checked")}>Check now</Button>{data.mayConfigure && <Button size="sm" variant="outline" leftIcon={<Settings2 className="h-3.5 w-3.5" />} onClick={limits}>Alert rules</Button>}</>}>
      {data && <>
        <ul className="flex flex-wrap gap-2 text-xs">{Object.entries(data.states).map(([key]) => <li key={key} className="flex items-center gap-1.5"><StatusPill list={HEALTH} value={key} /><b>{data.rows.filter((r) => r.state === key).length}</b></li>)}</ul>
        <Panel title="Open alerts" note="An alert ends by itself when the cause is gone.">
          {data.alerts.length ? <ul className="divide-y divide-zinc-100">{data.alerts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-xs">
              <div className="min-w-0"><p className={`font-semibold ${a.severity === "urgent" ? "text-rose-700" : "text-zinc-900"}`}>{a.title}</p><p className="text-zinc-600">{a.message}</p><p className="text-[11px] text-zinc-500">{at(a.at)}{a.seenBy ? ` · seen by ${a.seenBy}` : ""}</p></div>
              <div className="flex gap-2">{a.href && <Link href={a.href} className="inline-flex h-8 items-center rounded-lg border border-zinc-200 px-3 font-semibold hover:bg-zinc-50">Open</Link>}{a.mayAnswer && !a.seenBy && <Button size="sm" variant="outline" onClick={() => run("seen", { id: a.id }, "Marked as seen")}>I saw it</Button>}</div>
            </li>))}</ul> : <p className="py-4 text-center text-xs text-zinc-500">No open alerts.</p>}
        </Panel>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{data.rows.map((row) => <BranchCard key={row.id} row={row} />)}</div>
      </>}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}
