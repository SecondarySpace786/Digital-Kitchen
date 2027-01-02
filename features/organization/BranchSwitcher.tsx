"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Building2, Check, ChevronsUpDown, Loader2, Search, Store, Warehouse } from "lucide-react";
import { useConnectionStatus } from "@/components/realtime/hooks";
import { Button } from "@/components/ui/Button";
import { connectionLabel, LiveStatusDot } from "@/components/ui/LiveStatusDot";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { BRANCH_STATUSES, type BranchStatus } from "@/lib/organization/branch";
import { loadJson } from "@/lib/realtime/load";
import { cn } from "@/lib/utils";
import type { SwitchBranch } from "@/services/organization/switcher.service";
import { leftBehind, openBranch, readRecent, tabMoved } from "./switch";

export interface Place {
  branchId: string;
  branchName: string;
  organizationName: string;
  isWarehouse: boolean;
  headOffice: boolean;
}

const OVERVIEW = "/dashboard/organization";
const DOT: Record<string, string> = { green: "bg-emerald-500", amber: "bg-amber-500", blue: "bg-sky-500", red: "bg-rose-500", zinc: "bg-zinc-400" };
const HUB = { NONE: "Online only", ONLINE: "Local Hub connected", QUIET: "Local Hub not heard from" } as const;

function BranchRow({ branch, active, busy, onChoose }: { branch: SwitchBranch; active: boolean; busy: boolean; onChoose: () => void }) {
  const status = BRANCH_STATUSES[branch.status as BranchStatus];
  const Icon = branch.kind === "WAREHOUSE" ? Warehouse : Store;
  return (
    <button type="button" role="option" aria-selected={active} disabled={busy} onClick={onChoose}
      className={cn("flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50 disabled:opacity-60",
        active ? "border-amber-300 bg-amber-50/60" : "border-zinc-200 bg-white hover:border-amber-300")}>
      <Icon className="h-4 w-4 shrink-0 text-zinc-500" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-zinc-900">{branch.name}</span>
        <span className="block truncate text-xs text-zinc-500">{[branch.code, branch.city, HUB[branch.hub]].filter(Boolean).join(" · ")}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-zinc-600"><span className={cn("h-2 w-2 rounded-full", DOT[status?.tone ?? "zinc"])} />{status?.label}</span>
      {active && <Check aria-label="Open now" className="h-4 w-4 shrink-0 text-amber-700" />}
    </button>
  );
}

function SwitchDialog({ place, userId, onClose }: { place: Place; userId: string; onClose: () => void }) {
  const { toast } = useToast();
  const [branches, setBranches] = useState<SwitchBranch[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<{ go: () => Promise<void>; left: string[]; name: string } | null>(null);
  const [recent] = useState(() => readRecent(userId));

  useEffect(() => {
    loadJson<{ branches: SwitchBranch[] }>("/api/branches").then((reply) => setBranches(reply.branches), () => setFailed(true));
  }, []);

  const needle = search.trim().toLowerCase();
  const shown = useMemo(() => (branches ?? []).filter((b) => (!city || b.city === city) && (!needle || [b.name, b.code, b.city, b.organization].some((v) => v?.toLowerCase().includes(needle)))), [branches, needle, city]);
  const cities = [...new Set((branches ?? []).map((b) => b.city).filter((c): c is string => !!c))].sort();
  const organizations = [...new Map(shown.map((b) => [b.organizationId, b.organization]))];
  const recents = needle || city ? [] : recent.map((id) => shown.find((b) => b.id === id)).filter((b): b is SwitchBranch => !!b && b.id !== place.branchId);

  const run = async (go: () => Promise<void>) => {
    setBusy(true);
    try { await go(); } catch (error) {
      toast({ variant: "error", title: (error as Error).message });
      setBusy(false);
    }
  };
  const choose = async (branch: SwitchBranch) => {
    if (branch.id === place.branchId) return onClose();
    const go = () => openBranch(userId, branch.id);
    const left = await leftBehind(place.branchId, userId);
    if (left.length) setAsking({ go, left, name: branch.name });
    else await run(go);
  };
  const row = (branch: SwitchBranch) => <BranchRow key={branch.id} branch={branch} active={branch.id === place.branchId} busy={busy} onChoose={() => void choose(branch)} />;

  if (asking) {
    return (
      <Modal open onClose={onClose} title={`Leave ${place.branchName}?`}>
        <ul className="list-disc space-y-2 pl-5 text-sm text-zinc-700">{asking.left.map((line) => <li key={line}>{line}</li>)}</ul>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setAsking(null)}>Stay here</Button>
          <Button variant="secondary" isLoading={busy} onClick={() => void run(asking.go)}>Open {asking.name}</Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title="Switch branch" description={place.organizationName}>
      <div className="space-y-3">
        {place.headOffice && (
          <a href={OVERVIEW} className="flex min-h-12 items-center gap-3 rounded-xl border border-zinc-900 bg-zinc-900 px-3 py-2 text-sm font-semibold text-white hover:bg-zinc-800">
            <Building2 className="h-4 w-4 text-amber-400" /> All branches · Head office
          </a>
        )}
        <div className="flex flex-wrap gap-2">
          <label className="relative min-w-40 flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
            <input autoFocus aria-label="Search branches" placeholder="Name, code or city" value={search} onChange={(e) => setSearch(e.target.value)}
              className="h-10 w-full rounded-xl border border-zinc-200 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/40" />
          </label>
          {cities.length > 1 && (
            <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className="h-10 rounded-xl border border-zinc-200 bg-white px-3 text-sm">
              <option value="">All cities</option>
              {cities.map((c) => <option key={c}>{c}</option>)}
            </select>
          )}
        </div>
        <div role="listbox" aria-label="Branches" className="max-h-[50dvh] space-y-3 overflow-y-auto pr-1">
          {failed ? <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">The branches could not be loaded. Check the connection and try again.</p>
            : !branches ? <p className="flex items-center gap-2 p-3 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading branches…</p>
              : !shown.length ? <p className="p-3 text-sm text-zinc-500">No branch matches.</p> : (
                <>
                  {recents.length > 0 && <div className="space-y-1.5"><p className="text-xs font-semibold text-zinc-500">Recent</p>{recents.map(row)}</div>}
                  {organizations.map(([id, name]) => (
                    <div key={id} className="space-y-1.5">
                      {(organizations.length > 1 || recents.length > 0) && <p className="text-xs font-semibold text-zinc-500">{organizations.length > 1 ? name : "All"}</p>}
                      {shown.filter((b) => b.organizationId === id).map(row)}
                    </div>
                  ))}
                </>
              )}
        </div>
      </div>
    </Modal>
  );
}

/** The workspace card of somebody who works in several branches. */
export function BranchSwitcher({ place, userId, watch = false }: { place: Place; userId: string; watch?: boolean }) {
  const { toast } = useToast();
  const status = useConnectionStatus();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (watch && tabMoved(place.branchId)) toast({ variant: "info", title: `This tab now shows ${place.branchName}`, description: "The branch was changed in another tab." });
  }, [watch, place.branchId, place.branchName, toast]);

  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} style={{ "--i": 1 } as React.CSSProperties}
        className="nav-enter nav-label mx-3 mt-4 flex w-[calc(100%-1.5rem)] shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-[#f8f7f4] p-3 text-left hover:border-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800">{place.isWarehouse ? <Warehouse className="h-4 w-4" /> : <Store className="h-4 w-4" />}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11px] text-zinc-500">{place.organizationName}</span>
          <span className="block truncate text-xs font-semibold text-zinc-900">{place.branchName}</span>
          <span className="flex items-center gap-1.5 text-[11px] text-zinc-500"><LiveStatusDot status={status} className="h-1.5 w-1.5" /><span className="truncate">{connectionLabel(status)}</span></span>
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-zinc-400" />
        <span className="sr-only">Switch branch</span>
      </button>
      {/* The sidebar is its own layer, so a dialog inside it would open behind the page. */}
      {open && createPortal(<SwitchDialog place={place} userId={userId} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
