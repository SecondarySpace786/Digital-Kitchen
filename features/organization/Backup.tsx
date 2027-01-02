"use client";

import React, { useState } from "react";
import { Archive, Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { Panel, Pill, downloadFile } from "@/features/analytics/shared";
import { call, messageOf } from "@/features/complaints/request";
import { PageShell } from "@/features/inventory/parts";
import { Check } from "@/features/loyalty/shared";
import type { backupResource } from "@/services/organization/backup.service";
import { at, BranchPicker, ORG_API, useOffice, type Read } from "./shared";

type Data = Extract<Read<typeof backupResource>, { sets: unknown }>;
type Preview = Extract<Read<typeof backupResource>, { access: unknown }>;
type Set = Data["sets"][number];
type Kind = keyof Data["kinds"];
const URL = `${ORG_API}/backup`;
const post = <T,>(action: string, data: unknown) => call<T>(URL, "POST", { action, data });
const TONE = { OK: "good", PARTIAL: "wait", FAILED: "bad", WAITING: "plain" } as const;
const WORD = { OK: "Saved", PARTIAL: "Saved without some pictures", FAILED: "Not saved", WAITING: "Waiting" } as const;
const HELP: Record<Kind, string> = { ORGANIZATION: "Every branch, and what belongs to head office: transfers, requests, history and settings.", BRANCHES: "Only the branches you choose.", CONFIGURATION: "Settings, branches and access rights. No orders, customers or money." };

export function BackupScreen() {
  const { toast } = useToast();
  const { data, error, stale, refresh } = useOffice<Data>("backup");
  const [kind, setKind] = useState<Kind>("ORGANIZATION");
  const [ids, setIds] = useState<string[]>([]);
  const [progress, setProgress] = useState<Set | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [parts, setParts] = useState({ records: true, settings: false });
  const [busy, setBusy] = useState(false);
  const fail = (problem: unknown) => toast({ variant: "error", title: messageOf(problem) });
  const work = async (job: () => Promise<unknown>) => { setBusy(true); try { await job(); } catch (problem) { fail(problem); } finally { setBusy(false); void refresh(); } };

  /** Branch after branch, so many branches never meet a time limit. Closing the page only pauses it. */
  const go = (first: () => Promise<Set>) => work(async () => {
    try {
      let set = await first();
      setProgress(set);
      while (!set.finishedAt) { set = await post<Set>("step", { id: set.id }); setProgress(set); }
      const failed = set.branches.filter((b) => b.status === "FAILED").length;
      toast(failed ? { variant: "error", title: `${failed} branches were not saved` } : { variant: "success", title: "Backup finished" });
    } finally { setProgress(null); }
  });
  const kinds = data ? (Object.keys(data.kinds) as Kind[]).filter((k) => k === "BRANCHES" || data.everywhere) : [];
  const chosen = kinds.includes(kind) ? kind : kinds[0];
  return (
    <PageShell title="Organization Backup" description="Copies of every branch and of head office. Automatic backups of each branch keep running as before." onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}>
      {data && <>
        <Panel title="New backup"><div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="What to save">{kinds.map((k) => <button key={k} type="button" role="radio" aria-checked={chosen === k} onClick={() => setKind(k)} className={`cursor-pointer rounded-xl border p-3 text-left text-xs ${chosen === k ? "border-amber-500 bg-amber-50" : "border-zinc-200 hover:bg-zinc-50"}`}><b className="block text-sm text-zinc-900">{data.kinds[k]}</b><span className="text-zinc-600">{HELP[k]}</span></button>)}</div>
          {chosen === "BRANCHES" && <BranchPicker branches={data.branches} value={ids} onChange={setIds} />}
          <Button variant="secondary" leftIcon={<Archive className="h-4 w-4" />} isLoading={busy} disabled={busy || (chosen === "BRANCHES" && !ids.length)} onClick={() => void go(() => post<Set>("start", { kind: chosen, branchIds: chosen === "BRANCHES" ? ids : [] }))}>Start backup</Button>
          {progress && <div role="status" className="space-y-2"><progress className="h-2 w-full accent-amber-600" max={progress.branches.length || 1} value={progress.branches.filter((b) => b.status !== "WAITING").length} /><p className="text-xs text-zinc-600">{progress.branches.filter((b) => b.status !== "WAITING").length} of {progress.branches.length} branches saved. Keep this page open.</p></div>}
        </div></Panel>
        <Panel title="Saved backups" note={data.storage === "local" ? "Stored on this server. Keep a downloaded copy somewhere else as well." : "Stored encrypted. Downloading and restoring need a recent sign-in."}>
          {data.sets.length ? <ul className="divide-y divide-zinc-100">{data.sets.map((s) => <li key={s.id} className="space-y-2 py-3 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold text-zinc-900">{data.kinds[s.kind]}</p><p className="text-zinc-500">{at(s.createdAt)}, {s.createdBy}</p></div><div className="flex flex-wrap gap-1.5">{!s.finishedAt && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void go(async () => s)}>Go on</Button>}<Button size="sm" variant="outline" disabled={busy} leftIcon={<Download className="h-3.5 w-3.5" />} onClick={() => void work(() => downloadFile(`${URL}?download=${s.id}`))}>Download</Button>{data.mayRestore && s.kind !== "BRANCHES" && <Button size="sm" variant="outline" disabled={busy} onClick={() => void work(async () => { setParts({ records: s.kind === "ORGANIZATION", settings: false }); setPreview(await call<Preview>(`${URL}?preview=${s.id}`)); })}>Restore…</Button>}{data.mayRestore && <Button size="sm" variant="ghost" disabled={busy} onClick={() => { if (window.confirm("Delete this organization backup for good? The backups inside each branch stay.")) void work(() => post("remove", { id: s.id })); }}>Delete</Button>}</div></div>
            {s.branches.length > 0 && <ul className="flex flex-wrap gap-2">{s.branches.map((b) => <li key={b.id} className="flex items-center gap-1.5" title={b.note ?? undefined}><span>{b.name}</span><Pill tone={TONE[b.status]}>{WORD[b.status]}</Pill>{b.backupId && <button type="button" className="cursor-pointer font-semibold text-amber-800 hover:underline" onClick={() => void work(() => downloadFile(`${URL}?download=${s.id}&of=${b.id}`))}>File</button>}</li>)}</ul>}
          </li>)}</ul> : <p className="py-4 text-center text-xs text-zinc-500">No organization backup yet.</p>}
        </Panel>
      </>}
      {preview && <Modal open onClose={() => setPreview(null)} size="lg" title="Restore the head office part" description={`Backup of ${at(preview.createdAt)}. Orders and menus of a branch are restored in that branch, under Settings, Backup.`}>
        <div className="space-y-4 text-xs">
          {preview.records.length > 0 && <div><Check label="Bring back missing records" hint="Records that are still there are never changed." checked={parts.records} onChange={(records) => setParts({ ...parts, records })} /><table className="w-full text-left"><thead className="text-zinc-500"><tr><th className="py-1">Records</th><th>Added</th><th>Already there</th><th>Cannot be added</th></tr></thead><tbody className="divide-y divide-zinc-100">{preview.records.map((r) => <tr key={r.name}><td className="py-1.5">{r.name}</td><td className="font-semibold">{r.add}</td><td>{r.existing}</td><td>{r.skipped}</td></tr>)}</tbody></table></div>}
          <Check label="Put back the organization settings" hint={preview.settings.length ? `Changes: ${preview.settings.join(", ")}` : "They are the same as now."} checked={parts.settings} disabled={!preview.settings.length} onChange={(settings) => setParts({ ...parts, settings })} />
          <p className="text-zinc-500">The backup lists {preview.access} access rights. They are never restored by themselves.</p>
          <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3"><Button variant="outline" onClick={() => setPreview(null)}>Cancel</Button><Button variant="secondary" isLoading={busy} disabled={!parts.records && !parts.settings} onClick={() => { if (window.confirm("Restore the chosen parts now?")) void work(async () => { await post("restore", { id: preview.id, ...parts, confirm: true }); setPreview(null); toast({ variant: "success", title: "Restored" }); }); }}>Restore</Button></div>
        </div>
      </Modal>}
    </PageShell>
  );
}
