"use client";

import React, { useState } from "react";
import { Plus, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { UrlTabs, useUrlState } from "@/components/ui/UrlTabs";
import { FormModal, type FormSpec, type Values } from "@/features/inventory/FormModal";
import { label, PageShell, RecordTable, Stat, Status } from "@/features/inventory/parts";
import { formatQuantity } from "@/lib/inventory/units";
import { REQUEST_STATUSES } from "@/lib/organization/purchases";
import { formatCurrency } from "@/lib/utils";
import type { purchasesResource } from "@/services/organization/purchases.service";
import { BranchPicker, day, StatusPill, useOffice, type Read, type ScreenProps } from "./shared";
import { StockRequest } from "./StockRequest";

type Data = Extract<Read<typeof purchasesResource>, { rows: unknown }>;
type Row = Data["rows"][number];
type Run = (action: string, input: unknown, done?: string) => Promise<boolean>;
const TABS = [["requests", "Requests"], ["orders", "Combined orders"], ["suppliers", "Suppliers"], ["costs", "Cost comparison"]] as const;
const SELECT = "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900";

/** One purchase order for several approved requests. Each part stays tied to the branch that asked. */
function OrderForm({ data, requests, currency, run, onClose }: { data: Data; requests: Row[]; currency: string; run: Run; onClose: () => void }) {
  const [v, setV] = useState({ buyerId: data.buyers.length === 1 ? data.buyers[0].id : "", supplierId: "", expectedAt: "", notes: "", transport: "", tax: "", discount: "" });
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const buyer = data.buyers.find((b) => b.id === v.buyerId);
  const set = (next: Partial<typeof v>) => setV({ ...v, ...next });
  const items = requests.flatMap((r) => r.items.filter((i) => i.approved > 0).map((i) => ({ ...i, branch: r.branch })));
  // Asked per article: the same article of several branches has one price.
  const groups = [...Map.groupBy(items, (i) => `${i.name.toLowerCase()}|${i.unit}`).values()];
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const ok = await run("order", { ...v, requestIds: requests.map((r) => r.id), transport: Number(v.transport || 0), tax: Number(v.tax || 0), discount: Number(v.discount || 0), prices: groups.flatMap((g) => (prices[g[0].id] ? g.map((i) => ({ itemId: i.id, price: Number(prices[g[0].id]) })) : [])) }, "Order made");
    if (ok) onClose(); else setBusy(false);
  };
  return (
    <Modal open onClose={onClose} size="xl" title="Make one order" description={`For ${requests.length} ${requests.length === 1 ? "request" : "requests"}. The order appears in the purchases of the buyer, where goods are received and the supplier is paid.`}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Who buys</span><select required className={SELECT} value={v.buyerId} onChange={(e) => set({ buyerId: e.target.value, supplierId: "" })}><option value="">Choose…</option>{data.buyers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Supplier</span><select required className={SELECT} value={v.supplierId} onChange={(e) => set({ supplierId: e.target.value })}><option value="">Choose…</option>{buyer?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>{buyer && !buyer.suppliers.length && <span className="block text-xs text-amber-800">This buyer has no suppliers yet. Share one under Suppliers.</span>}</label>
        </div>
        <div className="space-y-2"><p className="text-xs font-semibold text-zinc-700">Goods</p>{groups.map((g) => <div key={g[0].id} className="grid items-end gap-2 rounded-xl border border-zinc-200 p-3 sm:grid-cols-[1fr_10rem]"><div className="text-xs"><p className="font-semibold text-zinc-900">{g[0].name}</p><p className="text-zinc-500">{g.map((i) => `${i.branch}: ${i.approved} ${i.unit}`).join(", ")}</p></div><Input label={`Price, ${currency}`} type="number" min={0} step="any" value={prices[g[0].id] ?? ""} onChange={(e) => setPrices({ ...prices, [g[0].id]: e.target.value })} hint="Per kg, litre or piece. Empty takes the last price." /></div>)}</div>
        <div className="grid gap-3 sm:grid-cols-2"><Input label="Expected on" type="date" value={v.expectedAt} onChange={(e) => set({ expectedAt: e.target.value })} /><Input label="Note for the supplier" value={v.notes} onChange={(e) => set({ notes: e.target.value })} /><Input label="Transport" type="number" min={0} step="any" value={v.transport} onChange={(e) => set({ transport: e.target.value })} /><Input label="Tax" type="number" min={0} step="any" value={v.tax} onChange={(e) => set({ tax: e.target.value })} /><Input label="Discount" type="number" min={0} step="any" value={v.discount} onChange={(e) => set({ discount: e.target.value })} /></div>
        <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3"><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" variant="secondary" isLoading={busy}>Make the order</Button></div>
      </form>
    </Modal>
  );
}

function ShareSupplier({ data, supplier, run, onClose }: { data: Data; supplier: Data["suppliers"][number]; run: Run; onClose: () => void }) {
  const free = data.branches.filter((b) => !supplier.branches.some((s) => s.branchId === b.id));
  const [ids, setIds] = useState<string[]>([]);
  return <Modal open onClose={onClose} title={`Share ${supplier.name}`} description="Adds the supplier to these branches. Each branch keeps its own balance."><div className="space-y-4">{free.length ? <BranchPicker branches={free} value={ids} onChange={setIds} /> : <p className="text-xs text-zinc-600">Every branch already has this supplier.</p>}<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="secondary" disabled={!ids.length} onClick={async () => { if (await run("shareSupplier", { supplierId: supplier.id, branchIds: ids }, "Supplier shared")) onClose(); }}>Share</Button></div></div></Modal>;
}

export function PurchasesScreen({ currency, permissions }: ScreenProps) {
  const { params, go } = useUrlState();
  const { data, error, stale, refresh, run } = useOffice<Data>("purchases");
  const [asking, setAsking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [ordering, setOrdering] = useState(false);
  const [sharing, setSharing] = useState<Data["suppliers"][number] | null>(null);
  const [form, setForm] = useState<FormSpec | null>(null);
  const may = permissions.includes("purchases.approve");
  const tabs = TABS.filter(([key]) => key === "requests" || may);
  const tab = tabs.find(([key]) => key === params.get("tab"))?.[0] ?? "requests";
  const money = (value: number) => formatCurrency(value, currency);
  const orderable = data?.rows.filter((r) => r.steps.includes("order")) ?? [];
  const chosen = orderable.filter((r) => picked.includes(r.id));

  const decide = (r: Row) => setForm({
    title: `Decide ${r.number}`, description: `${r.branch}, asked by ${r.requestedBy ?? "TableOS"}`, submitLabel: "Save",
    initial: { decision: "yes", items: r.items.map((i) => ({ itemId: i.id, name: `${i.name}, ${i.unit}`, quantity: i.quantity })) },
    fields: [{ name: "decision", label: "Decision", type: "select", required: true, options: [{ value: "yes", label: "Approve" }, { value: "no", label: "Reject" }] }, { name: "note", label: "Note" }, { name: "items", label: "Approved quantities", type: "lines", showIf: (v) => v.decision === "yes", fields: [{ name: "name", label: "", type: "heading" }, { name: "quantity", label: "Quantity", type: "number" }] }],
    onSubmit: (v) => run("decide", { id: r.id, approve: v.decision === "yes", note: v.note, items: v.decision === "yes" ? (v.items as Values[]).map((i) => ({ itemId: i.itemId, quantity: Number(i.quantity) || 0 })) : [] }, "Decision saved"),
  });
  const supply = (r: Row) => setForm({ title: `Supply ${r.number} from stock`, description: "Makes a stock transfer instead of buying.", submitLabel: "Make the transfer", fields: [{ name: "fromId", label: "Take it from", type: "select", required: true, options: data!.buyers.filter((b) => b.id !== r.branchId).map((b) => ({ value: b.id, label: b.name })) }], onSubmit: (v) => run("supply", { id: r.id, fromId: v.fromId }, "Transfer made") });
  const act = (r: Row, step: string) => {
    if (step === "decide") return decide(r);
    if (step === "supply") return supply(r);
    if (step === "order") { setPicked([r.id]); return setOrdering(true); }
    void run(step, { id: r.id }, step === "distribute" ? "Its share is on the way as a stock transfer" : "Saved");
  };
  const STEP: Record<string, string> = { decide: "Decide", order: "Order", supply: "From stock", reopen: "Order again", distribute: "Hand out", cancel: "Cancel" };

  return (
    <PageShell title="Purchasing for All Branches" description="Branches ask, head office approves and buys together" onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}
      actions={data && <>{chosen.length > 1 && <Button size="sm" variant="secondary" leftIcon={<ShoppingCart className="h-3.5 w-3.5" />} onClick={() => setOrdering(true)}>Order {chosen.length} together</Button>}{data.branches.some((b) => b.mayRequest) && <Button size="sm" variant={chosen.length > 1 ? "outline" : "secondary"} leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAsking(true)}>Ask for goods</Button>}</>}>
      {data && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat title="Waiting for approval" value={data.counts.pending} /><Stat title="Approved, not ordered" value={data.counts.approved} /><Stat title="Ordered" value={data.counts.ordered} />{may && <Stat title="Owed to suppliers" value={money(data.counts.owed)} />}</div>
        {tabs.length > 1 && <UrlTabs label="Purchasing" tabs={tabs} current={tab} onOpen={(key) => go({ tab: key === "requests" ? null : key })} />}
        {tab === "requests" && <RecordTable name="Purchase requests" rows={data.rows} empty="No branch asked for anything yet." filters={[{ label: "Status", value: (r) => REQUEST_STATUSES[r.status as keyof typeof REQUEST_STATUSES].label }, { label: "Branch", value: (r) => r.branch ?? "" }]}
          columns={[
            { header: "Request", value: (r) => r.number, render: (r) => <span className="flex items-start gap-2">{r.steps.includes("order") && <input type="checkbox" aria-label={`Choose ${r.number}`} className="mt-0.5 h-4 w-4 accent-amber-600" checked={picked.includes(r.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((p) => p !== r.id))} />}<span><b className="text-zinc-900">{r.number}</b><span className="block text-[11px] text-zinc-500">{r.branch}, {day(r.createdAt)}</span></span></span> },
            { header: "Goods", value: (r) => r.items.map((i) => `${i.name} ${formatQuantity(i.approved || i.quantity, i.unit)}`).join(", ") }, { header: "Needed by", value: (r) => day(r.neededBy) },
            { header: "Status", value: (r) => r.status, render: (r) => <><StatusPill list={REQUEST_STATUSES} value={r.status} />{(r.order || r.transfer) && <span className="mt-1 block text-[11px] text-zinc-500">{r.transfer ? `Transfer ${r.transfer.number}` : `${r.order!.number}, ${r.order!.supplier}, ${label(r.order!.status)}`}</span>}{r.decisionNote && <span className="block text-[11px] text-zinc-500">{r.decisionNote}</span>}</> },
          ]} actions={(r) => <div className="flex flex-wrap justify-end gap-1.5">{r.steps.map((s) => <Button key={s} size="sm" variant={s === "cancel" ? "ghost" : "outline"} onClick={() => act(r, s)}>{STEP[s]}</Button>)}</div>} />}
        {tab === "orders" && <RecordTable name="Combined orders" rows={data.allocations} empty="No combined orders yet."
          columns={[{ header: "Order", value: (o) => o.number, render: (o) => <><b className="text-zinc-900">{o.number}</b><span className="block text-[11px] text-zinc-500">{o.supplier}, bought by {o.buyer}</span></> }, { header: "Status", value: (o) => o.status, render: (o) => <Status value={o.status} /> },
            { header: "Who gets what", value: (o) => o.items.map((i) => `${i.name}: ${formatQuantity(i.ordered, i.unit)}`).join("; "), render: (o) => <ul className="space-y-1">{o.items.map((i) => <li key={i.id}><b>{i.name}</b>, {i.received} of {i.ordered} {i.unit} received<span className="block text-[11px] text-zinc-500">{i.parts.map((p) => `${p.branch}: ${p.quantity} ${i.unit}`).join(", ")}</span></li>)}</ul> }]} />}
        {tab === "suppliers" && <RecordTable name="Suppliers of all branches" rows={data.suppliers} empty="No suppliers yet."
          columns={[{ header: "Supplier", value: (s) => s.name, render: (s) => <><b className="text-zinc-900">{s.name}</b><span className="block text-[11px] text-zinc-500">{s.branches.map((b) => b.branch).join(", ")}</span></> }, { header: "Bought", value: (s) => s.bought, render: (s) => money(s.bought) }, { header: "Paid", value: (s) => s.paid, render: (s) => money(s.paid) }, { header: "Owed", value: (s) => s.owed, render: (s) => <b>{money(s.owed)}</b> }, { header: "Orders", value: (s) => s.orders }, { header: "Days to deliver", value: (s) => s.deliveryDays ?? "—" }, { header: "On time", value: (s) => (s.onTime === null ? "—" : `${s.onTime}%`) }, { header: "Refused goods", value: (s) => (s.rejected === null ? "—" : `${s.rejected}%`) }]}
          actions={(s) => <Button size="sm" variant="outline" onClick={() => setSharing(s)}>Share</Button>} />}
        {tab === "costs" && <><p className="text-xs text-zinc-500">What each branch really paid in the last {data.costDays} days. Large deliveries count more in the average.</p><RecordTable name="Cost comparison" rows={data.costs} empty="No goods were received in this time."
          columns={[{ header: "Article", value: (c) => c.name }, { header: "Average price", value: (c) => c.average, render: (c) => `${money(c.average)} per ${c.unit}` }, { header: "By branch", value: (c) => c.places.map((p) => `${p.branch}: ${p.price}`).join("; "), render: (c) => <ul>{c.places.map((p, i) => <li key={p.branchId}>{p.branch}: <b className={i === 0 && c.places.length > 1 ? "text-emerald-700" : ""}>{money(p.price)}</b></li>)}</ul> }, { header: "Paid above the best price", value: (c) => c.extra, render: (c) => money(c.extra) }]} /></>}
      </>}
      {asking && data && <StockRequest title="Ask for goods" description="Head office approves and buys, or sends it from the warehouse." source="purchases?ingredients=" branchLabel="For branch" branches={data.branches.filter((b) => b.mayRequest)} submitLabel="Ask" onSubmit={(v) => run("request", { branchId: v.branchId, neededBy: v.neededBy, note: v.note, items: v.items.map((i) => ({ ingredientId: i.ingredientId, quantity: Number(i.quantity) })) }, "Request sent")} onClose={() => setAsking(false)} />}
      {ordering && data && chosen.length > 0 && <OrderForm data={data} requests={chosen} currency={currency} run={run} onClose={() => { setOrdering(false); setPicked([]); }} />}
      {sharing && data && <ShareSupplier data={data} supplier={sharing} run={run} onClose={() => setSharing(null)} />}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}
