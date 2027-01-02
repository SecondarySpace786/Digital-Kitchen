"use client";

import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useUnsaved } from "@/components/navigation/unsaved";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useFetched } from "@/features/complaints/request";
import { ORG_API } from "./shared";

interface Ingredient { id: string; name: string; unit: string; onHand: number }
interface Line { ingredientId: string; quantity: string }
export interface StockRequestValues { branchId: string; otherId: string; neededBy: string; note: string; items: Line[] }
const SELECT = "h-10 w-full min-w-0 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900";

/** One branch whose stock list is used, optionally a second branch, and the goods. */
export function StockRequest({ title, description, source, branchLabel, branches, other, initial, submitLabel, onSubmit, onClose }: {
  title: string; description: string;
  /** Where the stock list of a branch comes from, for example "transfers?stock=". */
  source: string;
  branchLabel: string; branches: readonly { id: string; name: string }[];
  other?: { label: string; branches: readonly { id: string; name: string }[] };
  initial?: Partial<StockRequestValues>; submitLabel: string;
  onSubmit: (values: StockRequestValues) => Promise<boolean>; onClose: () => void;
}) {
  const [v, setV] = useState<StockRequestValues>({ branchId: branches.length === 1 ? branches[0].id : "", otherId: "", neededBy: "", note: "", items: [{ ingredientId: "", quantity: "" }], ...initial });
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  useUnsaved(changed);
  const set = (next: Partial<StockRequestValues>) => { setChanged(true); setV((old) => ({ ...old, ...next })); };
  const { data, error, loading } = useFetched<{ ingredients: Ingredient[] }>(v.branchId ? `${ORG_API}/${source}${v.branchId}` : null, []);
  const line = (index: number, next: Partial<Line>) => set({ items: v.items.map((item, i) => (i === index ? { ...item, ...next } : item)) });
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    if (await onSubmit({ ...v, items: v.items.filter((i) => i.ingredientId && Number(i.quantity) > 0) })) onClose(); else setBusy(false);
  };
  return (
    <Modal open onClose={onClose} size="lg" title={title} description={description}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">{branchLabel}</span><select required className={SELECT} value={v.branchId} onChange={(e) => set({ branchId: e.target.value, items: [{ ingredientId: "", quantity: "" }] })}><option value="">Choose…</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          {other && <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">{other.label}</span><select required className={SELECT} value={v.otherId} onChange={(e) => set({ otherId: e.target.value })}><option value="">Choose…</option>{other.branches.filter((b) => b.id !== v.branchId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
          <Input label="Needed by" type="date" value={v.neededBy} onChange={(e) => set({ neededBy: e.target.value })} /><Input label={other ? "Reason" : "Note"} value={v.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} />
        </div>
        {v.branchId && <fieldset className="space-y-2"><legend className="text-xs font-semibold text-zinc-700">Goods</legend>
          {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}{loading && <p className="text-xs text-zinc-500">Loading the stock list…</p>}
          {data && v.items.map((item, i) => { const chosen = data.ingredients.find((x) => x.id === item.ingredientId); return (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-end gap-2">
              <select aria-label={`Item ${i + 1}`} required className={SELECT} value={item.ingredientId} onChange={(e) => line(i, { ingredientId: e.target.value })}><option value="">Choose…</option>{data.ingredients.filter((x) => x.id === item.ingredientId || !v.items.some((o) => o.ingredientId === x.id)).map((x) => <option key={x.id} value={x.id}>{x.name}, {x.onHand} {x.unit} there</option>)}</select>
              <Input label={`Quantity${chosen ? `, ${chosen.unit}` : ""}`} type="number" min={0} step="any" required value={item.quantity} onChange={(e) => line(i, { quantity: e.target.value })} />
              <Button size="sm" variant="ghost" aria-label={`Remove item ${i + 1}`} disabled={v.items.length === 1} onClick={() => set({ items: v.items.filter((_, n) => n !== i) })}><Trash2 className="h-4 w-4" /></Button>
            </div>); })}
          {data && <Button size="sm" variant="outline" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => set({ items: [...v.items, { ingredientId: "", quantity: "" }] })}>Add item</Button>}
        </fieldset>}
        <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3"><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" variant="secondary" isLoading={busy}>{submitLabel}</Button></div>
      </form>
    </Modal>
  );
}
