"use client";

import React, { useState } from "react";
import { useUnsaved } from "@/components/navigation/unsaved";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Panel, Pill } from "@/features/analytics/shared";
import { call, messageOf } from "@/features/complaints/request";
import { label, PageShell } from "@/features/inventory/parts";
import { Check } from "@/features/loyalty/shared";
import type { SettingMode, SettingState } from "@/lib/organization/settings";
import type { settingsResource } from "@/services/organization/settings.service";
import { BranchPicker, ORG_API, useOffice, type Read } from "./shared";

type Data = Read<typeof settingsResource>;
type Run = (action: string, input: unknown, done?: string) => Promise<boolean>;
interface Affected { id: string; name: string; changes: { setting: string; field: string; before: unknown; after: unknown }[] }

const SELECT = "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900";
const MODES: Record<SettingMode, string> = { FREE: "Each branch decides", SHARED: "Shared, a branch may change it", LOCKED: "Locked by head office" };
const STATES: Record<SettingState, { text: string; tone: "plain" | "good" | "wait" | "info" }> = { FREE: { text: "Own", tone: "plain" }, INHERITED: { text: "Inherited", tone: "good" }, OVERRIDDEN: { text: "Overridden", tone: "wait" }, LOCKED: { text: "Locked", tone: "info" } };
const words = (value: unknown) => (value === null || value === undefined || value === "" ? "—" : Array.isArray(value) ? value.map((v) => label(String(v))).join(", ") : typeof value === "boolean" ? (value ? "On" : "Off") : String(value));
const fieldName = (field: string) => field.replace(/([A-Z])/g, " $1").toLowerCase().replace(/^./, (c) => c.toUpperCase());

function Shared({ data, run }: { data: Data; run: Run }) {
  const [modes, setModes] = useState(() => Object.fromEntries(data.shared.map((s) => [s.key, s.mode])) as Record<string, SettingMode>);
  const [sourceId, setSourceId] = useState(data.branches[0]?.id ?? "");
  const [preview, setPreview] = useState<Affected[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = data.shared.some((s) => s.mode !== modes[s.key]);
  useUnsaved(changed);
  const look = async () => {
    setBusy(true); setProblem(null);
    await call<{ branches: Affected[] }>(`${ORG_API}/settings`, "POST", { action: "preview", data: { modes, sourceId } }).then((r) => setPreview(r.branches), (error) => setProblem(messageOf(error)));
    setBusy(false);
  };
  const share = async () => { setBusy(true); if (await run("share", { modes, sourceId }, "Settings shared")) setPreview(null); setBusy(false); };
  return (
    <Panel title="Shared branch settings" note="Shared values come from the branch you choose. You see every change before it happens.">
      <ul className="divide-y divide-zinc-100">{data.shared.map((s) => (
        <li key={s.key} className="grid gap-2 py-3 sm:grid-cols-[1fr_15rem] sm:items-center">
          <div><p className="text-sm font-semibold text-zinc-900">{s.label}</p><p className="text-xs text-zinc-500">{s.note}</p></div>
          <select aria-label={s.label} disabled={!data.canEdit} className={SELECT} value={modes[s.key]} onChange={(e) => setModes({ ...modes, [s.key]: e.target.value as SettingMode })}>{Object.entries(MODES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </li>))}</ul>
      {data.canEdit && <div className="flex flex-wrap items-end gap-3 border-t border-zinc-100 pt-3"><label className="block min-w-48 flex-1 space-y-1.5 sm:max-w-xs"><span className="text-xs font-semibold text-zinc-700">Take the values from</span><select className={SELECT} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>{data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label><Button variant="secondary" isLoading={busy} onClick={() => void look()}>Show the changes</Button></div>}
      {problem && <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">{problem}</p>}
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[40rem] text-left text-xs"><thead className="text-zinc-500"><tr><th scope="col" className="py-2 pr-3 font-semibold">Branch</th>{data.shared.map((s) => <th key={s.key} scope="col" className="py-2 pr-3 font-semibold">{s.label}</th>)}</tr></thead>
        <tbody className="divide-y divide-zinc-100">{data.branches.map((b) => <tr key={b.id}><th scope="row" className="py-2 pr-3 font-semibold text-zinc-900">{b.name}</th>{data.shared.map((s) => { const state = (b.states as Record<string, SettingState>)[s.key]; return <td key={s.key} className="py-2 pr-3"><Pill tone={STATES[state].tone}>{STATES[state].text}</Pill>{state === "OVERRIDDEN" && data.canEdit && <button type="button" className="mt-1 block cursor-pointer text-[11px] font-semibold text-amber-800 hover:underline" onClick={() => run("follow", { branchId: b.id, setting: s.key }, "The branch follows head office again")}>Follow again</button>}</td>; })}</tr>)}</tbody></table></div>
      {preview && <Modal open onClose={() => setPreview(null)} size="lg" title="What changes" description="Nothing has been changed yet.">
        <div className="space-y-4">{preview.length ? preview.map((b) => <section key={b.id}><h3 className="text-sm font-bold text-zinc-900">{b.name}</h3><ul className="mt-1 space-y-1 text-xs">{b.changes.map((c) => <li key={c.field}><b>{fieldName(c.field)}</b>: {words(c.before)} <span aria-hidden>→</span><span className="sr-only">becomes</span> {words(c.after)}</li>)}</ul></section>) : <p className="text-xs text-zinc-600">No value changes in any branch. Only the rules are saved.</p>}
          <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3"><Button variant="outline" onClick={() => setPreview(null)}>Back</Button><Button variant="secondary" isLoading={busy} onClick={() => void share()}>Save</Button></div></div>
      </Modal>}
    </Panel>
  );
}

type Rule = Data["settings"];
type Edits = { name?: string; logoUrl?: string; publicPage?: boolean; customers?: Partial<Rule["customers"]>; loyalty?: Rule["loyalty"]; routing?: Partial<Rule["routing"]>; transfers?: Rule["transfers"] };

function Rules({ data, run }: { data: Data; run: Run }) {
  const s = data.settings;
  // Only what was changed here is sent, so nothing that somebody else saved in the meantime is undone.
  const [edits, setEdits] = useState<Edits>({});
  const v = {
    name: data.organization.name, logoUrl: data.organization.logoUrl ?? "", publicPage: s.publicPage, ...edits, customers: { ...s.customers, ...edits.customers }, loyalty: { ...s.loyalty, ...edits.loyalty }, routing: { ...s.routing, ...edits.routing }, transfers: { ...s.transfers, ...edits.transfers },
  };
  const changed = Object.keys(edits).length > 0;
  const [busy, setBusy] = useState(false);
  useUnsaved(changed);
  const set = (next: Edits) => setEdits((old) => ({
    ...old, ...next, ...(next.customers && { customers: { ...old.customers, ...next.customers } }), ...(next.routing && { routing: { ...old.routing, ...next.routing } }),
  }));
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const ok = await run("rules", edits, "Organization saved");
    setBusy(false);
    if (ok) setEdits({});
  };
  return (
    <form onSubmit={save}><fieldset disabled={!data.canEdit} className="grid gap-4 lg:grid-cols-2">
      <Panel title="Organization"><div className="space-y-3"><Input label="Name" required maxLength={80} value={v.name} onChange={(e) => set({ name: e.target.value })} /><ImageUploadField label="Logo" folder="branding" value={v.logoUrl} onChange={(logoUrl) => set({ logoUrl })} /><Check label="Guest page with all branches" hint={`/branches/${data.organization.slug}`} checked={v.publicPage} onChange={(publicPage) => set({ publicPage })} /><Check label="Another person has to approve a stock transfer" checked={v.transfers.separateApproval} onChange={(separateApproval) => set({ transfers: { separateApproval } })} /></div></Panel>
      <Panel title="Customers and complaints"><div className="space-y-3">{data.canEdit && !data.isOwner && <p className="text-xs text-zinc-500">Only the organization owner decides whether branches share customers and where points count.</p>}<Check label="Know guests in every branch" disabled={!data.isOwner} hint="Records are only joined after the guest proved the same phone number or email in both branches. Names are never compared." checked={v.customers.shared} onChange={(shared) => set({ customers: { shared } })} /><Check label="Tell the next branch about an earlier complaint" hint="Staff with customer access see what happened when the guest orders again." checked={v.customers.complaintAlerts} onChange={(complaintAlerts) => set({ customers: { complaintAlerts } })} /><Input label="For how many days" type="number" min={1} max={365} value={String(v.customers.complaintDays)} onChange={(e) => set({ customers: { complaintDays: e.target.value as never } })} /></div></Panel>
      <Panel title="Loyalty"><fieldset disabled={!data.isOwner} className="space-y-3"><label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Points can be used</span><select className={SELECT} value={v.loyalty.scope} onChange={(e) => set({ loyalty: { ...v.loyalty, scope: e.target.value as typeof v.loyalty.scope } })}><option value="BRANCH">Only where they were earned</option><option value="ORGANIZATION">In every branch</option><option value="SELECTED">In chosen branches</option></select></label>{v.loyalty.scope !== "BRANCH" && !v.customers.shared && <p className="text-xs font-semibold text-amber-800">This needs &ldquo;Know guests in every branch&rdquo;.</p>}{v.loyalty.scope === "SELECTED" && <BranchPicker branches={data.branches} value={v.loyalty.branchIds} onChange={(branchIds) => set({ loyalty: { ...v.loyalty, branchIds } })} />}</fieldset></Panel>
      <Panel title="Delivery"><div className="space-y-3"><label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Suggest the branch with the</span><select className={SELECT} value={v.routing.by} onChange={(e) => set({ routing: { by: e.target.value as typeof v.routing.by } })}><option value="TIME">Fastest delivery</option><option value="DISTANCE">Shortest distance</option><option value="FEE">Lowest charge</option></select></label><Input label="Skip a branch with more waiting orders than" type="number" min={0} max={1000} value={String(v.routing.maxWaiting)} onChange={(e) => set({ routing: { maxWaiting: e.target.value as never } })} hint="0 means no limit. An order that was placed is never moved by itself." /></div></Panel>
      {data.canEdit && <div className="lg:col-span-2"><Button type="submit" variant="secondary" isLoading={busy} disabled={!changed}>Save</Button></div>}
    </fieldset></form>
  );
}

export function SettingsScreen() {
  const { data, error, stale, refresh, run } = useOffice<Data>("settings");
  return (
    <PageShell title="Organization Settings" description="What all branches share, and what each one decides itself" onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}>
      {data && <><Shared key={JSON.stringify(data.shared.map((s) => s.mode))} data={data} run={run} /><Rules data={data} run={run} /></>}
    </PageShell>
  );
}
