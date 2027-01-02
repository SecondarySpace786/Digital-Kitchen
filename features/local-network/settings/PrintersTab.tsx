"use client";

import React, { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import type { PrintJob, Printer } from "@/lib/local-hub/protocol";
import { useHubData, usePrintJobs } from "../hooks";
import type { Network } from "./data";
import { Card, Empty, Field, SELECT, when } from "./parts";

const JOB: Record<PrintJob["status"], ["success" | "warning" | "danger" | "neutral", string]> = { QUEUED: ["neutral", "Waiting"], SENDING: ["neutral", "Sending"], DONE: ["success", "Accepted by the printer"], FAILED: ["danger", "Failed"], UNCERTAIN: ["warning", "Look at the printer"] };
const NEW: Omit<Printer, "id"> = { name: "", kind: "NETWORK", target: "", port: 9100, width: 80, receipts: false, stations: [], cut: true, enabled: true };

export function PrintersTab({ network }: { network: Network }) {
  const { live, act, acting } = network;
  const { value, jobs, reload } = usePrintJobs();
  const [editing, setEditing] = useState<(Omit<Printer, "id"> & { id?: string }) | null>(null);
  if (!live) return <Card title="Printers"><Empty>Printers belong to the Local Hub. Connect this device to it as a manager to see them.</Empty></Card>;
  const printers = value?.printers ?? [];
  return (
    <div className="space-y-4">
      <Card title="Printers" note="Kitchen tickets and receipts, printed by the Hub's computer." action={<Button size="sm" variant="secondary" onClick={() => setEditing(NEW)}>Add printer</Button>}>
        {!printers.length ? <Empty>No printer is set up. Tills can still print from the browser.</Empty> : (
          <ul className="divide-y divide-zinc-100">{printers.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div><p className="flex items-center gap-2"><strong className="text-sm text-zinc-900">{p.name}</strong>{!p.enabled && <Badge variant="neutral">Switched off</Badge>}</p><p className="text-zinc-500">{p.kind === "NETWORK" ? `${p.target}:${p.port}` : p.target} · {p.width} mm{p.receipts && " · receipts"}{p.stations.length > 0 && ` · ${p.stations.includes("ALL") ? "all kitchen tickets" : `${p.stations.length} ${p.stations.length === 1 ? "station" : "stations"}`}`}</p></div>
              <div className="flex gap-1.5"><Button size="sm" variant="outline" isLoading={acting === `test:${p.id}`} onClick={() => void act(`test:${p.id}`, "printer.test", { printerId: p.id }, "Test print sent")}>Test print</Button><Button size="sm" variant="outline" onClick={() => setEditing(p)}>Edit</Button><Button size="sm" variant="outline" className="text-rose-700 dark:text-rose-400" onClick={async () => { if (window.confirm(`Remove ${p.name}?`) && (await act("remove", "printer.remove", { printerId: p.id }, "Removed"))) reload(); }}>Remove</Button></div>
            </li>
          ))}</ul>
        )}
      </Card>
      <Card title="Print history" note="“Accepted” means that the printer took the data. Only a look at the paper proves that it came out.">
        {!jobs.length ? <Empty>Nothing was printed yet.</Empty> : (
          <ul className="divide-y divide-zinc-100">{jobs.slice(0, 40).map((job) => (
            <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0 flex-1 basis-56"><p className="font-semibold text-zinc-900">{job.title}{job.copyOf && " (copy)"}</p><p className="text-zinc-500">{job.printer} · {job.byName} · {when(job.createdAt)}{job.status !== "DONE" && job.message && ` · ${job.message}`}</p></div>
              <Badge variant={JOB[job.status][0]}>{JOB[job.status][1]}</Badge>
              {(job.status === "FAILED" || job.status === "UNCERTAIN") && <Button size="sm" variant="outline" isLoading={acting === job.id} onClick={() => void act(job.id, "job.retry", { jobId: job.id }, "Printing again")}>Print again</Button>}
            </li>
          ))}</ul>
        )}
      </Card>
      {editing && <EditPrinter initial={editing} windows={value?.windows ?? []} network={network} onClose={() => { setEditing(null); reload(); }} />}
    </div>
  );
}

function EditPrinter({ initial, windows, network, onClose }: { initial: Omit<Printer, "id"> & { id?: string }; windows: string[]; network: Network; onClose: () => void }) {
  const [form, setForm] = useState(initial);
  const { value } = useHubData("setup", {});
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });
  const pick = (id: string, on: boolean) => set({ stations: on ? [...form.stations, id] : form.stations.filter((s) => s !== id) });
  const check = (label: string, checked: boolean, change: (on: boolean) => void) => <label key={label} className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-amber-600" checked={checked} onChange={(e) => change(e.target.checked)} />{label}</label>;
  return (
    <Modal open onClose={onClose} title={initial.id ? initial.name : "Add printer"} footer={<><Button variant="outline" onClick={onClose}>Close</Button><Button isLoading={network.acting === "printer"} disabled={form.name.trim().length < 2 || !form.target.trim()} onClick={async () => { if (await network.act("printer", "printer.save", form, "Saved")) onClose(); }}>Save</Button></>}>
      <div className="grid gap-3 text-xs">
        <Input label="Name" maxLength={40} placeholder="Kitchen printer" value={form.name} onChange={(e) => set({ name: e.target.value })} />
        <Field label="How it is connected"><select className={SELECT} value={form.kind} onChange={(e) => set({ kind: e.target.value as Printer["kind"], target: "" })}><option value="NETWORK">Network printer (ESC/POS)</option><option value="WINDOWS">USB or other printer set up in Windows (ESC/POS)</option></select></Field>
        {form.kind === "NETWORK" ? <div className="grid grid-cols-[1fr_7rem] gap-3"><Input label="Address" placeholder="192.168.1.50" value={form.target} onChange={(e) => set({ target: e.target.value })} /><Input label="Port" type="number" min={1} max={65535} value={form.port} onChange={(e) => set({ port: Number(e.target.value) })} /></div>
          : <Field label="Printer on the Hub's computer"><select className={SELECT} value={form.target} onChange={(e) => set({ target: e.target.value })}><option value="">Choose…</option>{windows.map((name) => <option key={name} value={name}>{name}</option>)}</select></Field>}
        <Field label="Paper"><select className={SELECT} value={form.width} onChange={(e) => set({ width: Number(e.target.value) as 58 | 80 })}><option value={80}>80 mm</option><option value={58}>58 mm</option></select></Field>
        <fieldset className="grid gap-1.5"><legend className="mb-1 font-semibold text-zinc-700">Prints</legend>{check("Receipts", form.receipts, (on) => set({ receipts: on }))}{check("All kitchen tickets", form.stations.includes("ALL"), (on) => pick("ALL", on))}{!form.stations.includes("ALL") && (value?.stations ?? []).map((s) => check(`Tickets for ${s.name}`, form.stations.includes(s.id), (on) => pick(s.id, on)))}</fieldset>
        {check("Cuts the paper", form.cut, (on) => set({ cut: on }))}{check("Switched on", form.enabled, (on) => set({ enabled: on }))}
      </div>
    </Modal>
  );
}
