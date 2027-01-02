"use client";

import React, { useState } from "react";
import { Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { FormModal, type Field, type FormSpec, type Values } from "@/features/inventory/FormModal";
import { PageShell, Stat } from "@/features/inventory/parts";
import { Facts } from "@/features/delivery/hub/parts";
import { formatQuantity } from "@/lib/inventory/units";
import { papersOf, TRANSFER_PAPERS, transferPaper, type PaperTransfer, type TransferPaper } from "@/lib/organization/documents";
import { stepLabel, TRANSFER_STATUSES, TRANSFER_STEPS, type TransferStep } from "@/lib/organization/transfers";
import { useUrlState } from "@/components/ui/UrlTabs";
import { formatCurrency } from "@/lib/utils";
import type { transfersResource } from "@/services/organization/transfers.service";
import { at, day, StatusPill, useOffice, type Read, type ScreenProps } from "./shared";
import { StockRequest } from "./StockRequest";

type Data = Extract<Read<typeof transfersResource>, { rows: unknown }>;
type Transfer = Data["rows"][number];
type Item = Transfer["items"][number];
type Run = (action: string, input: unknown, done?: string) => Promise<boolean>;

const num = (value: unknown) => Number(value) || 0;
const NOTE: Field = { name: "note", label: "Note", wide: true };
const QUIET: TransferStep[] = ["reject", "cancel", "takeBack"];

const line = (item: Item, extra: Values): Values => ({ itemId: item.id, name: `${item.name}, ${item.unit}`, ...extra });
const quantities = (fields: Field[]): Field => ({ name: "items", label: "Goods", type: "lines", fields: [{ name: "name", label: "", type: "heading" }, ...fields] });
const number = (name: string, text: string): Field => ({ name, label: text, type: "number" });

/** The form of one step, filled with what is most likely. */
function stepForm(step: TransferStep, t: Transfer, run: Run): FormSpec {
  const requestKey = crypto.randomUUID();
  const rule = TRANSFER_STEPS[step];
  const send = (done: string, shape: (values: Values) => object = () => ({})) => (values: Values) => run(step, { id: t.id, requestKey, note: values.note, ...shape(values) }, done);
  const items = (values: Values, shape: (row: Values) => object) => ({ items: (values.items as Values[]).map((row) => ({ itemId: row.itemId, ...shape(row) })) });
  const base = { title: `${rule.label}: ${t.number}`, submitLabel: rule.label };
  switch (step) {
    case "approve": return { ...base, description: "You may approve less than was asked for. The goods are then reserved for this transfer.", initial: { items: t.items.map((i) => line(i, { quantity: i.requested })) }, fields: [quantities([number("quantity", "Approve")]), { name: "expectedAt", label: "Should arrive on", type: "date" }, NOTE], onSubmit: send("Approved", (v) => ({ expectedAt: v.expectedAt, ...items(v, (r) => ({ quantity: num(r.quantity) })) })) };
    case "dispatch": return { ...base, description: "The stock leaves the sending branch now, oldest batches first.", initial: { driver: t.driver, vehicle: t.vehicle, transportCost: t.transportCost || "", items: t.items.filter((i) => i.approved > 0).map((i) => line(i, { quantity: i.approved })) },
      fields: [quantities([number("quantity", "Send")]), { name: "driver", label: "Driver" }, { name: "vehicle", label: "Vehicle" }, { ...number("transportCost", "Transport cost"), hint: "For information. Book the expense in the branch that pays it." }, { name: "expectedAt", label: "Should arrive on", type: "date" }, NOTE],
      onSubmit: send("Goods sent", (v) => ({ driver: v.driver, vehicle: v.vehicle, transportCost: num(v.transportCost), expectedAt: v.expectedAt, ...items(v, (r) => ({ quantity: num(r.quantity) })) })) };
    case "receive": return { ...base, description: "Count what arrived. What you leave open stays on the way and can be received later.", initial: { items: t.items.filter((i) => i.open > 0).map((i) => line(i, { received: i.open, damaged: 0, missing: 0, name: `${i.name}: ${i.open} ${i.unit} on the way` })) },
      fields: [quantities([number("received", "Good"), number("damaged", "Damaged"), number("missing", "Missing"), { name: "note", label: "Note" }]), NOTE], onSubmit: send("Goods received", (v) => items(v, (r) => ({ received: num(r.received), damaged: num(r.damaged), missing: num(r.missing), note: r.note }))) };
    case "settle": return { ...base, description: "Say what became of the goods that were missing or damaged. What is neither found nor returned is written off.", initial: { items: t.items.filter((i) => i.damaged + i.missing > 0).map((i) => line(i, { arrived: 0, returned: 0, lossAt: "from", name: `${i.name}: ${i.missing} ${i.unit} missing, ${i.damaged} ${i.unit} damaged` })) },
      fields: [quantities([number("arrived", "Found at the receiver"), number("returned", "Back at the sender"), { name: "lossAt", label: "The rest is a loss of", type: "select", required: true, options: [{ value: "from", label: t.from.name }, { value: "to", label: t.to.name }] }]), { ...NOTE, required: true }], onSubmit: send("Difference settled", (v) => items(v, (r) => ({ arrived: num(r.arrived), returned: num(r.returned), lossAt: r.lossAt }))) };
    default: return { ...base, description: step === "takeBack" ? "Goods that are still on the way go back into the stock of the sender." : undefined, fields: [{ ...NOTE, required: step === "reject" }], onSubmit: send("Saved") };
  }
}

function Details({ transfer: t, currency, timezone, organization, onStep, onClose }: { transfer: Transfer; currency: string; timezone: string; organization: string; onStep: (step: TransferStep) => void; onClose: () => void }) {
  const { toast } = useToast();
  const print = (kind: TransferPaper) => {
    const page = window.open("", "_blank", "width=900,height=700");
    if (!page) return toast({ variant: "error", title: "Allow pop-ups to print this page." });
    page.opener = null;
    page.document.write(transferPaper(kind, t as unknown as PaperTransfer, { organization, currency, timezone }));
    page.document.close();
    page.focus();
    page.print();
  };
  return (
    <Modal open onClose={onClose} size="xl" title={t.number} description={`${t.from.name} to ${t.to.name}`}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><StatusPill list={TRANSFER_STATUSES} value={t.status} /><div className="flex flex-wrap gap-2">{papersOf(t as unknown as PaperTransfer).map((p) => <Button key={p} size="sm" variant="outline" leftIcon={<Printer className="h-3.5 w-3.5" />} onClick={() => print(p)}>{TRANSFER_PAPERS[p]}</Button>)}</div></div>
        <Facts rows={[["Asked by", `${t.requestedBy ?? "TableOS"}, ${at(t.createdAt)}`], t.reason ? ["Reason", t.reason] : null, t.neededBy ? ["Needed by", day(t.neededBy)] : null, t.expectedAt ? ["Should arrive", day(t.expectedAt)] : null, t.driver ? ["Driver", [t.driver, t.vehicle].filter(Boolean).join(", ")] : null, t.transportCost ? ["Transport", formatCurrency(t.transportCost, currency)] : null, t.value ? ["Value", formatCurrency(t.value, currency)] : null, t.notes ? ["Notes", t.notes] : null]} />
        <div className="overflow-x-auto rounded-xl border border-zinc-200"><table className="w-full min-w-[40rem] text-left text-xs"><thead className="bg-zinc-50 text-zinc-500"><tr>{["Item", "Asked", "Approved", "Sent", "Received", "Damaged", "Missing", "Returned", "On the way"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-zinc-100">{t.items.map((i) => <tr key={i.id}><th scope="row" className="px-3 py-2 font-semibold text-zinc-900">{i.name}<span className="block text-[11px] font-normal text-zinc-500">{i.unit}{i.note ? ` · ${i.note}` : ""}</span></th>{[i.requested, i.approved, i.dispatched, i.received, i.damaged, i.missing, i.returned, i.open].map((q, n) => <td key={n} className={`px-3 py-2 tabular-nums ${q > 0 && (n === 4 || n === 5) ? "font-bold text-rose-700" : ""}`}>{q}</td>)}</tr>)}</tbody></table></div>
        <ol className="space-y-2 border-l-2 border-zinc-200 pl-4 text-xs">{t.events.map((e) => <li key={e.id}><p className="font-semibold text-zinc-900">{stepLabel(e.action)}</p><p className="text-zinc-500">{[e.by, at(e.at), e.note].filter(Boolean).join(" · ")}</p></li>)}</ol>
        {t.steps.length > 0 && <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-100 pt-3">{(t.steps as TransferStep[]).map((s) => <Button key={s} size="sm" variant={QUIET.includes(s) ? "outline" : "secondary"} onClick={() => onStep(s)}>{TRANSFER_STEPS[s].label}</Button>)}</div>}
      </div>
    </Modal>
  );
}

const LISTS = { OPEN: "Open", "": "All", REQUESTED: "Waiting for approval", DISPUTED: "With a difference", COMPLETED: "Completed" } as const;

export function TransfersScreen({ currency, timezone, permissions, organization }: ScreenProps & { organization: string }) {
  const { params, go } = useUrlState();
  const [status, branch, openId] = [params.get("status") ?? "OPEN", params.get("branch") ?? "", params.get("open")];
  const { data, error, stale, refresh, run } = useOffice<Data>("transfers", new URLSearchParams({ ...(status && status !== "ALL" && { status }), ...(branch && { branch }) }).toString());
  const [asking, setAsking] = useState(!!params.get("from"));
  const [form, setForm] = useState<FormSpec | null>(null);
  const open = data?.rows.find((r) => r.id === openId);
  const mine = data?.branches.filter((b) => b.mine) ?? [];
  const closeForm = () => { setAsking(false); if (params.get("from")) go({ from: null, to: null, item: null, quantity: null }); };
  return (
    <PageShell title="Stock Transfers" description="Goods between branches and the warehouse. Stock is counted in one place at a time." onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}
      actions={data && mine.length > 0 && data.branches.length > 1 && permissions.includes("transfers.request") && <Button size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAsking(true)}>Ask for stock</Button>}>
      {data && <>
        <div className="grid grid-cols-3 gap-3"><Stat title="Waiting for approval" value={data.counts.waiting} /><Stat title="On the way" value={data.counts.moving} /><Stat title="Differences to settle" value={data.counts.disputed} /></div>
        <div className="flex flex-wrap gap-2"><select aria-label="Status" className="h-9 rounded-xl border border-zinc-200 bg-white px-3 text-xs" value={status} onChange={(e) => go({ status: e.target.value === "OPEN" ? null : e.target.value || "ALL" })}>{Object.entries(LISTS).map(([k, t]) => <option key={k} value={k || "ALL"}>{t}</option>)}</select><select aria-label="Branch" className="h-9 max-w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs" value={branch} onChange={(e) => go({ branch: e.target.value || null })}><option value="">Every branch</option>{data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        {data.rows.length ? <ul className="space-y-3">{data.rows.map((t) => (
          <li key={t.id} className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="text-sm font-bold text-zinc-900">{t.from.name} <span aria-hidden>→</span><span className="sr-only">to</span> {t.to.name}</p><p className="text-xs text-zinc-500">{t.number} · {at(t.createdAt)}{t.expectedAt ? ` · should arrive ${day(t.expectedAt)}` : ""}</p></div><StatusPill list={TRANSFER_STATUSES} value={t.status} /></div>
            <p className="mt-2 text-xs text-zinc-700">{t.items.slice(0, 4).map((i) => `${i.name} ${formatQuantity(i.dispatched || i.approved || i.requested, i.unit)}`).join(", ")}{t.items.length > 4 && ` and ${t.items.length - 4} more`}</p>
            <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => go({ open: t.id })}>Details</Button>{(t.steps as TransferStep[]).filter((s) => !QUIET.includes(s)).map((s) => <Button key={s} size="sm" variant="secondary" onClick={() => setForm(stepForm(s, t, run))}>{TRANSFER_STEPS[s].label}</Button>)}</div>
          </li>))}</ul> : <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">{status === "OPEN" ? "No open transfers." : "No transfers here."}</p>}
      </>}
      {asking && data && <StockRequest title="Ask for stock" description="The sending branch approves it before anything moves." source="transfers?stock=" branchLabel="Send from" branches={data.branches} other={{ label: "Deliver to", branches: data.branches }} submitLabel="Ask for stock"
        initial={params.get("from") ? { branchId: params.get("from")!, otherId: params.get("to") ?? "", ...(params.get("item") && { items: [{ ingredientId: params.get("item")!, quantity: params.get("quantity") ?? "" }] }) } : { otherId: mine.length === 1 ? mine[0].id : "" }}
        onSubmit={(v) => run("request", { fromId: v.branchId, toId: v.otherId, neededBy: v.neededBy, reason: v.note, items: v.items.map((i) => ({ ingredientId: i.ingredientId, quantity: Number(i.quantity) })) }, "Stock requested")} onClose={closeForm} />}
      {open && !form && <Details transfer={open} currency={currency} timezone={timezone} organization={organization} onStep={(s) => setForm(stepForm(s, open, run))} onClose={() => go({ open: null })} />}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}
