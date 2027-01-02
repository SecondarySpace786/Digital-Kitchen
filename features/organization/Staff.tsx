"use client";

import React, { useState } from "react";
import { ArrowRightLeft, KeyRound } from "lucide-react";
import { useUnsaved } from "@/components/navigation/unsaved";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Panel, Pill } from "@/features/analytics/shared";
import { FormModal, type FormSpec } from "@/features/inventory/FormModal";
import { label, PageShell, RecordTable, Stat } from "@/features/inventory/parts";
import { Check } from "@/features/loyalty/shared";
import type { staffResource } from "@/services/organization/staff.service";
import { BranchPicker, day, useOffice, type Read } from "./shared";

type Data = Read<typeof staffResource>;
type Person = Data["people"][number];
type Grant = Person["grants"][number];
const SELECT = "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900";
const BRANCH_ROLES = ["MANAGER", "ACCOUNTANT", "WAITER", "KITCHEN", "CASHIER", "RECEPTIONIST", "CLEANING", "RIDER"];

/** Stored as the first moment without access. People think of the last day with it. */
const lastDay = (endsAt: string | null | undefined) => (endsAt ? new Date(new Date(endsAt).getTime() - 1).toISOString().slice(0, 10) : undefined);

function AccessForm({ data, person, grant, run, onClose }: { data: Data; person: Person; grant: Grant | null; run: (action: string, input: unknown, done?: string) => Promise<boolean>; onClose: () => void }) {
  const [v, setV] = useState({
    role: grant?.role ?? "", scope: grant?.scope ?? "BRANCHES", branchIds: grant?.branchIds ?? [], region: grant?.region ?? "",
    permissions: { ...(grant?.permissions as Record<string, boolean> | undefined) }, startsAt: grant?.startsAt?.slice(0, 10) ?? "", endsAt: lastDay(grant?.endsAt) ?? "",
  });
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  useUnsaved(changed);
  const set = (next: Partial<typeof v>) => { setChanged(true); setV((old) => ({ ...old, ...next })); };
  const role = data.roles.find((r) => r.key === v.role);
  const names = data.permissions as Record<string, string>;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const ok = await run("assign", { ...(grant && { id: grant.id }), userId: person.id, ...v, region: v.scope === "REGION" ? v.region : "", branchIds: v.scope === "BRANCHES" ? v.branchIds : [] }, "Access saved");
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal open onClose={onClose} size="lg" title={`Access for ${person.name}`} description="Works next to what they already do in their own branch.">
      <form onSubmit={save} className="space-y-4">
        <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Role</span>
          <select required className={SELECT} value={v.role} onChange={(e) => set({ role: e.target.value, permissions: {} })}><option value="">Choose…</option>{data.roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
          {role && <span className="block text-xs text-zinc-500">{role.description}</span>}</label>
        <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Where</span>
          <select className={SELECT} value={v.scope} onChange={(e) => set({ scope: e.target.value as typeof v.scope })}><option value="BRANCHES">Chosen branches</option>{data.regions.length > 0 && <option value="REGION">A region</option>}<option value="ALL">All branches, also new ones</option></select></label>
        {v.scope === "BRANCHES" && <BranchPicker branches={data.branches} value={v.branchIds} onChange={(branchIds) => set({ branchIds })} />}
        {v.scope === "REGION" && <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Region</span><select required className={SELECT} value={v.region} onChange={(e) => set({ region: e.target.value })}><option value="">Choose…</option>{data.regions.map((r) => <option key={r}>{r}</option>)}</select></label>}
        <div className="grid gap-3 sm:grid-cols-2"><Input label="From" type="date" value={v.startsAt} onChange={(e) => set({ startsAt: e.target.value })} hint="Empty starts now." /><Input label="Until" type="date" value={v.endsAt} onChange={(e) => set({ endsAt: e.target.value })} hint="For temporary work. It ends by itself." /></div>
        {!!role?.org.length && <details className="rounded-xl border border-zinc-200 p-3"><summary className="cursor-pointer text-xs font-semibold text-zinc-800">Limit what this role may do across branches</summary>
          <div className="mt-2 grid sm:grid-cols-2">{role.org.map((key) => <Check key={key} label={names[key]} checked={v.permissions[key] !== false} onChange={(on) => { const rest = Object.fromEntries(Object.entries(v.permissions).filter(([k]) => k !== key)); set({ permissions: on ? rest : { ...rest, [key]: false } }); }} />)}</div>
        </details>}
        <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3"><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" variant="secondary" isLoading={busy}>Save access</Button></div>
      </form>
    </Modal>
  );
}

export function StaffScreen() {
  const { data, error, stale, refresh, run } = useOffice<Data>("staff");
  const [access, setAccess] = useState<{ person: Person; grant: Grant | null } | null>(null);
  const [form, setForm] = useState<FormSpec | null>(null);

  const move = (person: Person) => setForm({
    title: `Move ${person.name}`, description: "A permanent transfer. Their history, hours and pay until that day stay with the old branch.",
    initial: { role: BRANCH_ROLES.includes(person.role) ? person.role : "" },
    fields: [
      { name: "toId", label: "New branch", type: "select", required: true, options: data!.branches.filter((b) => b.id !== person.restaurantId && b.status !== "ARCHIVED").map((b) => ({ value: b.id, label: b.name })) },
      { name: "role", label: "Works as", type: "select", required: true, options: BRANCH_ROLES.map((r) => ({ value: r, label: label(r) })) },
      { name: "effectiveOn", label: "From", type: "date", hint: "Empty moves them now." }, { name: "note", label: "Reason", wide: true },
    ],
    submitLabel: "Move", onSubmit: (values) => run("move", { userId: person.id, ...values }, "Move saved"),
  });
  const revoke = (person: Person, grant: Grant) => setForm({ title: `End access: ${grant.label}`, description: `${person.name} loses this access in ${grant.where} at once.`, fields: [], submitLabel: "End access", onSubmit: () => run("revoke", { id: grant.id }, "Access ended") });

  const pending = data?.moves.filter((m) => m.status === "PENDING") ?? [];
  return (
    <PageShell title="Staff Across Branches" description="Where people work, what they may do, and transfers between branches" onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}>
      {data && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat title="People" value={data.people.length} /><Stat title="On shift now" value={data.people.filter((p) => p.onShiftAt).length} /><Stat title="Work in several branches" value={data.people.filter((p) => p.grants.length).length} /><Stat title="Planned moves" value={pending.length} /></div>
        {pending.length > 0 && <Panel title="Planned moves"><ul className="divide-y divide-zinc-100">{pending.map((m) => <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"><span><b>{m.userName}</b> moves to {data.branches.find((b) => b.id === m.toId)?.name ?? "another branch"} on {day(m.effectiveOn)}</span><Button size="sm" variant="outline" onClick={() => run("cancelMove", { id: m.id }, "Move cancelled")}>Cancel the move</Button></li>)}</ul></Panel>}
        <RecordTable name="Staff across branches" rows={data.people} exportable empty="No staff yet."
          filters={[{ label: "Branch", value: (p) => p.branch ?? "—" }, { label: "Role", value: (p) => label(p.role) }, { label: "Now", value: (p) => (p.onShiftAt ? "On shift" : "Off shift") }]}
          columns={[
            { header: "Name", value: (p) => p.name, render: (p) => <span><b className="text-zinc-900">{p.name}</b><span className="block text-[11px] text-zinc-500">{[p.employeeCode, p.phone ?? p.email].filter(Boolean).join(" · ")}</span></span> },
            { header: "Own branch", value: (p) => p.branch ?? "—", render: (p) => <span>{p.branch ?? "—"}<span className="block text-[11px] text-zinc-500">{p.roleName ?? label(p.role)}</span></span> },
            { header: "Also works", value: (p) => p.grants.map((g) => `${g.label}: ${g.where}`).join("; "), render: (p) => p.grants.length ? <ul className="space-y-1">{p.grants.map((g) => <li key={g.id} className="flex flex-wrap items-center gap-1.5"><Pill tone="info">{g.label}</Pill><span>{g.where}{g.endsAt && `, until ${day(lastDay(g.endsAt))}`}</span><button type="button" className="cursor-pointer text-[11px] font-semibold text-amber-800 hover:underline" onClick={() => setAccess({ person: p, grant: g })}>Change</button><button type="button" className="cursor-pointer text-[11px] font-semibold text-rose-700 hover:underline" onClick={() => revoke(p, g)}>End</button></li>)}</ul> : <span className="text-zinc-500">Only there</span> },
            { header: "Now", value: (p) => p.onShiftAt ?? "Off shift", render: (p) => p.onShiftAt ? <Pill tone="good">{`On shift, ${p.onShiftAt}`}</Pill> : <span className="text-zinc-500">{p.isActive ? "Off shift" : "No access"}</span> },
          ]}
          actions={(p) => p.id === data.me ? null : <div className="flex flex-wrap justify-end gap-1.5">{data.roles.length > 0 && <Button size="sm" variant="outline" leftIcon={<KeyRound className="h-3.5 w-3.5" />} onClick={() => setAccess({ person: p, grant: null })}>Give access</Button>}{p.role !== "OWNER" && <Button size="sm" variant="ghost" leftIcon={<ArrowRightLeft className="h-3.5 w-3.5" />} onClick={() => move(p)}>Move</Button>}</div>} />
      </>}
      {access && data && <AccessForm data={data} person={access.person} grant={access.grant} run={run} onClose={() => setAccess(null)} />}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}
