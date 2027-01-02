"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Building2, ExternalLink, MoreHorizontal, Plus, Warehouse } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { Pill } from "@/features/analytics/shared";
import { messageOf } from "@/features/complaints/request";
import { FormModal, type FormSpec } from "@/features/inventory/FormModal";
import { PageShell } from "@/features/inventory/parts";
import { BRANCH_STATUSES, isOperating, NEXT_STATUS, type BranchStatus } from "@/lib/organization/branch";
import { BranchForm, type BranchRow, type Branches } from "./BranchForm";
import { day, OFFICE, StatusPill, useOffice } from "./shared";
import { leftBehind, openBranch } from "./switch";

const VERBS: Record<BranchStatus, { name: string; help: string }> = {
  ACTIVE: { name: "Open", help: "Staff and guests can use the branch." },
  CLOSED: { name: "Close for now", help: "Guests cannot order or book. Staff can still sign in." },
  SUSPENDED: { name: "Suspend", help: "Nobody works in this branch and its public pages are off. All records stay." },
  SCHEDULED: { name: "Plan the opening", help: "Opens by itself on the day you choose." },
  ARCHIVED: { name: "Archive", help: "For a branch that is closed for good. Its history stays and it can be brought back." },
};

function Card({ row, userId, seatId, onEdit, onStatus }: { row: BranchRow; userId: string; seatId: string; onEdit: () => void; onStatus: (status: BranchStatus) => void }) {
  const { toast } = useToast();
  const [menu, setMenu] = useState(false);
  const Icon = row.kind === "WAREHOUSE" ? Warehouse : Building2;
  const status = row.status as BranchStatus;
  const choices = NEXT_STATUS[status].filter((s) => !(row.isMain && (s === "SUSPENDED" || s === "ARCHIVED")));
  const enter = async () => {
    const left = await leftBehind(seatId, userId);
    if (left.length && !window.confirm(`${left.join("\n\n")}\n\nOpen ${row.name} now?`)) return;
    await openBranch(userId, row.id).catch((error) => toast({ variant: "error", title: messageOf(error) }));
  };
  return (
    <article className="flex flex-col rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5"><span className="rounded-xl bg-amber-50 p-2 text-amber-800"><Icon aria-hidden className="h-4 w-4" /></span><div className="min-w-0"><h2 className="truncate text-sm font-bold text-zinc-900">{row.name}</h2><p className="text-[11px] text-zinc-500">{[row.code, row.city, row.region].filter(Boolean).join(" · ")}</p></div></div>
        <StatusPill list={BRANCH_STATUSES} value={row.status} />
      </div>
      <div className="mt-2 flex flex-wrap gap-1">{row.isMain && <Pill tone="info">Main branch</Pill>}{row.kind === "WAREHOUSE" && <Pill>Warehouse</Pill>}{row.id === seatId && <Pill tone="good">You are here</Pill>}</div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">{([["Manager", row.manager ?? "Nobody yet"], ["Staff", row.staff], ["Hours", row.openingTime && row.closingTime ? `${row.openingTime} to ${row.closingTime}` : "—"], ["Phone", row.phone ?? "—"], ...(row.status === "SCHEDULED" && row.opensOn ? [["Opens on", day(row.opensOn)]] : []), ...(row.statusNote ? [["Note", row.statusNote]] : [])] as [string, React.ReactNode][]).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[11px] text-zinc-500">{k}</dt><dd className="truncate font-medium text-zinc-900">{v}</dd></div>)}</dl>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        {isOperating(row.status) && row.id !== seatId && <Button size="sm" variant="secondary" onClick={() => void enter()}>Open this branch</Button>}
        <Link href={`${OFFICE}?branches=${row.id}`} className="inline-flex h-8 items-center rounded-lg border border-zinc-200 px-3 text-xs font-semibold hover:bg-zinc-50">Figures</Link>
        {row.canEdit && <Button size="sm" variant="outline" onClick={onEdit}>Edit</Button>}
        {row.canEdit && choices.length > 0 && <div className="relative"><Button size="sm" variant="ghost" aria-expanded={menu} aria-label={`Change the status of ${row.name}`} onClick={() => setMenu(!menu)}><MoreHorizontal className="h-4 w-4" /></Button>
          {menu && <div className="absolute bottom-9 right-0 z-20 w-44 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg">{choices.map((s) => <button key={s} type="button" className="block min-h-9 w-full cursor-pointer rounded-lg px-3 text-left text-xs font-semibold text-zinc-700 hover:bg-zinc-100" onClick={() => { setMenu(false); onStatus(s); }}>{VERBS[s].name}</button>)}</div>}</div>}
      </div>
    </article>
  );
}

export function BranchesScreen({ userId, seatId }: { userId: string; seatId: string }) {
  const { data, error, stale, refresh, run } = useOffice<Branches>("branches");
  const [editing, setEditing] = useState<BranchRow | "new" | null>(null);
  const [form, setForm] = useState<FormSpec | null>(null);
  const [archived, setArchived] = useState(false);
  const [find, setFind] = useState("");
  const needle = find.trim().toLowerCase();
  const rows = (data?.rows ?? []).filter((r) => (archived || r.status !== "ARCHIVED") && (!needle || [r.name, r.code, r.city, r.region, r.manager].some((v) => v?.toLowerCase().includes(needle))));
  const put = data?.rows.filter((r) => r.status === "ARCHIVED").length ?? 0;

  const status = (row: BranchRow, next: BranchStatus) => setForm({
    title: `${VERBS[next].name}: ${row.name}`, description: VERBS[next].help, submitLabel: VERBS[next].name,
    fields: [{ name: "note", label: "Note for staff", wide: true }, ...(next === "SCHEDULED" ? [{ name: "opensOn", label: "Opens on", type: "date" as const, required: true }] : [])],
    onSubmit: (values) => run("status", { id: row.id, status: next, ...values }, "Status changed"),
  });

  return (
    <PageShell title="Branches" description={data ? `${data.organization.name}: ${data.rows.filter((r) => r.kind === "BRANCH").length} branches, ${data.rows.filter((r) => r.kind === "WAREHOUSE").length} warehouses` : "Every place of your organization"} onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}
      actions={data && <>{data.organization.publicPage && data.rows.filter((r) => r.kind === "BRANCH").length > 1 && <a className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-semibold hover:bg-zinc-50" href={`/branches/${data.organization.slug}`} target="_blank" rel="noreferrer">Guest page<ExternalLink aria-hidden className="h-3 w-3" /></a>}{data.canCreate && <Button size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setEditing("new")}>Add a branch</Button>}</>}>
      {data && <>
        <div className="flex flex-wrap items-center gap-3"><input aria-label="Search branches" placeholder="Search by name, code, city or manager" value={find} onChange={(e) => setFind(e.target.value)} className="h-9 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm sm:max-w-sm" />{put > 0 && <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-zinc-700"><input type="checkbox" className="h-4 w-4 accent-amber-600" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Show {put} archived</label>}</div>
        {rows.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{rows.map((row) => <Card key={row.id} row={row} userId={userId} seatId={seatId} onEdit={() => setEditing(row)} onStatus={(next) => status(row, next)} />)}</div> : <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">No branch matches.</p>}
        {data.rows.length === 1 && data.canCreate && <p className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600">You have one branch. Everything keeps working as it does now. Head office pages fill up as soon as you add a second branch or a warehouse.</p>}
      </>}
      {editing && data && <BranchForm data={data} row={editing === "new" ? null : editing} run={run} onClose={() => setEditing(null)} />}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}
