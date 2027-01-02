"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Panel } from "@/features/analytics/shared";
import { call, messageOf, useFetched } from "@/features/complaints/request";
import { FormModal, type FormSpec } from "@/features/inventory/FormModal";
import { PageShell, Status } from "@/features/inventory/parts";
import { Check } from "@/features/loyalty/shared";
import { DISH_FIELDS, PRICE_MODES, ROUNDINGS, type DishField, type PriceMode, type PublishMode } from "@/lib/organization/menu";
import { formatCurrency } from "@/lib/utils";
import type { menuResource } from "@/services/organization/menu.service";
import { at, BranchPicker, ORG_API, useOffice, type Read, type ScreenProps } from "./shared";

type Data = Read<typeof menuResource>;
type Dish = Data["dishes"][number];
type Kind = "PUBLISH" | "PRICE" | "RESTORE";
interface Change { branchId: string; branch: string; dish: string; label: string; before: string; after: string }
type Run = (action: string, input: unknown, done?: string) => Promise<boolean>;

const SELECT = "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900";
const TITLES: Record<Kind, { name: string; help: string }> = {
  PUBLISH: { name: "Publish the menu", help: "Sends dishes of the main branch to the branches you choose." },
  PRICE: { name: "Change prices", help: "Changes the price of the chosen dishes in the chosen branches." },
  RESTORE: { name: "Restore the head office version", help: "Puts back what head office last sent. The branch's own changes of these dishes are replaced." },
};

const Changes = ({ rows, total }: { rows: Change[]; total: number }) => (
  <div className="max-h-80 overflow-auto rounded-xl border border-zinc-200"><table className="w-full min-w-[32rem] text-left text-xs"><thead className="sticky top-0 bg-zinc-50 text-zinc-500"><tr>{["Branch", "Dish", "What", "Now", "New"].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
    <tbody className="divide-y divide-zinc-100">{rows.map((c, i) => <tr key={i}><td className="px-3 py-2">{c.branch}</td><td className="px-3 py-2 font-medium">{c.dish}</td><td className="px-3 py-2">{c.label}</td><td className="px-3 py-2 text-zinc-500">{c.before}</td><td className="px-3 py-2 font-semibold">{c.after}</td></tr>)}</tbody></table>
    {total > rows.length && <p className="px-3 py-2 text-xs text-zinc-500">And {total - rows.length} more.</p>}</div>
);

/** Choose, look at every change, and only then send it. */
function UpdateForm({ kind, data, dishIds, run, onClose }: { kind: Kind; data: Data; dishIds: string[]; run: Run; onClose: () => void }) {
  const others = data.branches.filter((b) => kind === "PRICE" || !b.isMain);
  const [branchIds, setBranchIds] = useState<string[]>(others.map((b) => b.id));
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<PublishMode>("KEEP");
  const [recipes, setRecipes] = useState(true);
  const [fields, setFields] = useState<DishField[]>(Object.keys(DISH_FIELDS) as DishField[]);
  const [price, setPrice] = useState({ mode: "PERCENT" as PriceMode, value: "", rounding: "10" });
  const [later, setLater] = useState("");
  const [shown, setShown] = useState<{ total: number; changes: Change[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const allFields = fields.length === Object.keys(DISH_FIELDS).length;
  const input = () => ({
    title: title || TITLES[kind].name, kind, branchIds, ...(dishIds.length && { dishIds }),
    ...(kind === "PUBLISH" && { mode, recipes, ...(!allFields && { fields }) }), ...(kind === "PRICE" && { mode: price.mode, value: Number(price.value), rounding: Number(price.rounding) }),
  });
  const look = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setProblem(null);
    await call<{ total: number; changes: Change[] }>(`${ORG_API}/menu`, "POST", { action: "preview", data: input() }).then(setShown, (error) => setProblem(messageOf(error)));
    setBusy(false);
  };
  const send = async () => {
    setBusy(true);
    const ok = later ? await run("schedule", { ...input(), applyAt: new Date(later).toISOString() }, "Update planned") : await run("apply", input(), "Menu updated");
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal open onClose={onClose} size="xl" title={TITLES[kind].name} description={TITLES[kind].help}>
      {!shown ? (
        <form onSubmit={look} className="space-y-4">
          <p className="text-xs text-zinc-600">{dishIds.length ? `${dishIds.length} dishes chosen.` : "All dishes."}</p>
          <Input label="Name of this update" value={title} maxLength={80} placeholder={TITLES[kind].name} onChange={(e) => setTitle(e.target.value)} />
          <BranchPicker branches={others} value={branchIds} onChange={setBranchIds} />
          {kind === "PRICE" && <div className="grid gap-3 sm:grid-cols-3">
            <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">How</span><select className={SELECT} value={price.mode} onChange={(e) => setPrice({ ...price, mode: e.target.value as PriceMode })}>{Object.entries(PRICE_MODES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
            <Input label={price.mode === "PERCENT" ? "Percent, minus lowers" : "Amount"} type="number" step="any" required value={price.value} onChange={(e) => setPrice({ ...price, value: e.target.value })} />
            <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Round to</span><select className={SELECT} value={price.rounding} onChange={(e) => setPrice({ ...price, rounding: e.target.value })}>{ROUNDINGS.map((r) => <option key={r} value={r}>{r}</option>)}</select></label>
          </div>}
          {kind === "PUBLISH" && <>
            <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">What a branch changed itself</span><select className={SELECT} value={mode} onChange={(e) => setMode(e.target.value as PublishMode)}><option value="KEEP">Keep it</option><option value="REPLACE">Replace it</option></select></label>
            <Check label="Send recipes as well" hint="Missing ingredients are added to the branch with no stock." checked={recipes} onChange={setRecipes} />
            <details className="rounded-xl border border-zinc-200 p-3"><summary className="cursor-pointer text-xs font-semibold text-zinc-800">{allFields ? "All details are sent" : `${fields.length} details are sent`}</summary><div className="mt-2 grid grid-cols-2 sm:grid-cols-3">{Object.entries(DISH_FIELDS).map(([key, text]) => <Check key={key} label={text} checked={fields.includes(key as DishField)} onChange={(on) => setFields(on ? [...fields, key as DishField] : fields.filter((f) => f !== key))} />)}</div></details>
          </>}
          {problem && <p role="alert" className="text-xs font-semibold text-rose-700">{problem}</p>}
          <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3"><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" variant="secondary" isLoading={busy} disabled={!branchIds.length || !fields.length}>Show the changes</Button></div>
        </form>
      ) : (
        <div className="space-y-4">
          <p className="text-sm font-semibold text-zinc-900">{shown.total ? `${shown.total} changes. Nothing has been changed yet.` : "There is nothing to change."}</p>
          {shown.total > 0 && <><Changes rows={shown.changes} total={shown.total} /><Input label="Do it later" type="datetime-local" value={later} onChange={(e) => setLater(e.target.value)} hint="On your clock. Empty changes the menus now. Open orders keep their prices. Planned updates run within a few minutes while somebody uses TableOS, and at least once a day." /></>}
          <div className="flex justify-between gap-2 border-t border-zinc-100 pt-3"><Button variant="outline" onClick={() => setShown(null)}>Back</Button>{shown.total > 0 && <Button variant="secondary" isLoading={busy} onClick={() => void send()}>{later ? "Plan the update" : "Change the menus"}</Button>}</div>
        </div>
      )}
    </Modal>
  );
}

function UpdateDetails({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useFetched<Data>(`${ORG_API}/menu?update=${id}`, []);
  const update = data?.updates.find((u) => u.id === id);
  return <Modal open onClose={onClose} size="xl" title={update?.title ?? "Menu update"}>{update ? <Changes rows={(update.changes ?? []) as unknown as Change[]} total={update.count} /> : <p className="text-xs text-zinc-500">{error ?? "Loading…"}</p>}</Modal>;
}

export function MenuScreen({ currency }: ScreenProps) {
  const { data, error, stale, refresh, run } = useOffice<Data>("menu");
  const [picked, setPicked] = useState<string[]>([]);
  const [find, setFind] = useState("");
  const [only, setOnly] = useState("");
  const [update, setUpdate] = useState<Kind | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [form, setForm] = useState<FormSpec | null>(null);
  const [limit, setLimit] = useState(50);
  const needle = find.trim().toLowerCase();
  const others = data?.branches.filter((b) => !b.isMain) ?? [];
  const dishes = (data?.dishes ?? []).filter((d) => (!needle || `${d.name} ${d.category}`.toLowerCase().includes(needle)) && (!only || (only === "changed" ? d.branches.some((b) => b.overridden.length) : only === "waiting" ? d.branches.some((b) => b.waiting) : d.branches.length < others.length)));

  const own = (dish: Dish, place: Dish["branches"][number]) => setForm({
    title: `${dish.name}, ${others.find((b) => b.id === place.branchId)?.name ?? "branch"}`, description: "A value you change here belongs to the branch and is kept by later updates.",
    initial: { basePrice: place.price, prepTimeMinutes: place.prepTimeMinutes, isAvailable: place.available },
    fields: [...(data!.can.price ? [{ name: "basePrice", label: `Price, ${currency}`, type: "number" as const, required: true }] : []), ...(data!.can.publish ? [{ name: "prepTimeMinutes", label: "Preparation, minutes", type: "number" as const }, { name: "isAvailable", label: "On the menu of this branch", type: "checkbox" as const, wide: true }] : [])],
    onSubmit: (v) => run("override", { branchId: place.branchId, dishId: dish.id, ...(data!.can.price && { basePrice: Number(v.basePrice) }), ...(data!.can.publish && { prepTimeMinutes: Number(v.prepTimeMinutes), isAvailable: !!v.isAvailable }) }, "Branch dish saved"),
  });

  return (
    <PageShell title="Menus of All Branches" description={data ? `The menu of ${data.main.name} is the head office menu` : "One menu for every branch"} onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}
      actions={data && others.length > 0 && <>{data.can.publish && <Button size="sm" variant="secondary" onClick={() => setUpdate("PUBLISH")}>{picked.length ? `Publish ${picked.length}` : "Publish the menu"}</Button>}{data.can.price && <Button size="sm" variant="outline" disabled={!picked.length} onClick={() => setUpdate("PRICE")}>Change prices</Button>}{data.can.publish && <Button size="sm" variant="outline" disabled={!picked.length} onClick={() => setUpdate("RESTORE")}>Restore</Button>}</>}>
      {data && (others.length === 0 ? <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">Add a second branch to share the menu with it.</p> : <>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Search dishes" placeholder="Search dishes" value={find} onChange={(e) => setFind(e.target.value)} className="h-9 min-w-40 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm sm:max-w-xs" />
          <select aria-label="Show" value={only} onChange={(e) => setOnly(e.target.value)} className="h-9 rounded-xl border border-zinc-200 bg-white px-3 text-xs"><option value="">All dishes</option><option value="changed">Changed by a branch</option><option value="waiting">Not up to date in a branch</option><option value="missing">Missing in a branch</option></select>
          <span className="text-xs text-zinc-500">{picked.length ? `${picked.length} chosen` : `${dishes.length} dishes`}</span>{picked.length > 0 && <Button size="sm" variant="ghost" onClick={() => setPicked([])}>Clear</Button>}
        </div>
        <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-xs"><table className="w-full min-w-[44rem] text-left text-xs">
          <thead className="bg-zinc-50 text-zinc-500"><tr><th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Choose all shown dishes" className="h-4 w-4 accent-amber-600" checked={dishes.length > 0 && dishes.every((d) => picked.includes(d.id))} onChange={(e) => setPicked(e.target.checked ? [...new Set([...picked, ...dishes.map((d) => d.id)])] : picked.filter((id) => !dishes.some((d) => d.id === id)))} /></th><th scope="col" className="px-3 py-2 font-semibold">Dish</th><th scope="col" className="px-3 py-2 font-semibold">{data.main.name}</th>{others.map((b) => <th key={b.id} scope="col" className="px-3 py-2 font-semibold">{b.name}</th>)}</tr></thead>
          <tbody className="divide-y divide-zinc-100">{dishes.slice(0, limit).map((d) => <tr key={d.id}>
            <td className="px-3 py-2"><input type="checkbox" aria-label={`Choose ${d.name}`} className="h-4 w-4 accent-amber-600" checked={picked.includes(d.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, d.id] : picked.filter((id) => id !== d.id))} /></td>
            <td className="px-3 py-2"><b className="text-zinc-900">{d.name}</b><span className="block text-[11px] text-zinc-500">{d.category}</span></td>
            <td className="px-3 py-2 tabular-nums">{formatCurrency(d.price, currency)}{!d.available && <span className="block text-[11px] text-rose-700">Off</span>}</td>
            {others.map((b) => { const place = d.branches.find((x) => x.branchId === b.id); return <td key={b.id} className="px-3 py-2">{place ? <button type="button" disabled={!data.can.price && !data.can.publish} onClick={() => own(d, place)} className="cursor-pointer rounded-lg px-1.5 py-1 text-left hover:bg-zinc-100 disabled:cursor-default"><span className={`tabular-nums ${place.price !== d.price ? "font-bold text-amber-800" : ""}`}>{formatCurrency(place.price, currency)}</span>{!place.available && <span className="block text-[11px] text-rose-700">Off</span>}{place.overridden.length > 0 && <span className="block text-[11px] text-zinc-500">Own: {place.overridden.map((f) => DISH_FIELDS[f as DishField]).join(", ")}</span>}{place.waiting && <span className="block text-[11px] font-semibold text-sky-800">New version waiting</span>}</button> : <span className="text-zinc-500">Not there</span>}</td>; })}
          </tr>)}</tbody></table>
          {!dishes.length && <p className="px-4 py-8 text-center text-xs text-zinc-500">No dish matches.</p>}</div>
        {dishes.length > limit && <div className="text-center"><Button size="sm" variant="outline" onClick={() => setLimit(limit + 50)}>Show more</Button></div>}
        {data.local.length > 0 && <Panel title="Only in one branch" note="Dishes a branch added itself. They are never touched by an update."><p className="text-xs text-zinc-700">{data.local.map((d) => `${d.name} (${data.branches.find((b) => b.id === d.branchId)?.name ?? "branch"})`).join(", ")}</p></Panel>}
        <Panel title="Updates">{data.updates.length ? <ul className="divide-y divide-zinc-100">{data.updates.map((u) => <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"><div><p className="font-semibold text-zinc-900">{u.title}</p><p className="text-zinc-500">{at(u.applyAt)} · {u.branchIds.length} {u.branchIds.length === 1 ? "branch" : "branches"} · {u.status === "SCHEDULED" ? "not applied yet" : `${u.count} ${u.count === 1 ? "change" : "changes"}`} · {u.createdBy}</p>{u.status === "FAILED" && <p className="font-semibold text-rose-700">Nothing was changed: {u.error}</p>}</div><div className="flex items-center gap-2"><Status value={u.status} /><Button size="sm" variant="ghost" onClick={() => setDetails(u.id)}>Details</Button>{u.status === "SCHEDULED" && data.can.publish && <Button size="sm" variant="outline" onClick={() => run("cancel", { id: u.id }, "Update cancelled")}>Cancel</Button>}</div></li>)}</ul> : <p className="py-4 text-center text-xs text-zinc-500">Nothing was published yet.</p>}</Panel>
      </>)}
      {update && data && <UpdateForm kind={update} data={data} dishIds={picked} run={run} onClose={() => setUpdate(null)} />}
      {details && <UpdateDetails id={details} onClose={() => setDetails(null)} />}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}
