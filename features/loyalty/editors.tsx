"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { Modal } from "@/components/ui/Modal";
import { Field, FIELD } from "@/features/complaints/parts";
import { call, type Wire } from "@/features/complaints/request";
import type { BenefitConfig, BenefitType, TimeWindow } from "@/lib/loyalty/benefits";
import { CHANNEL_LABELS, CHANNELS, type Channel } from "@/lib/loyalty/program";
import type { Catalog } from "@/services/loyalty/catalog.service";
import { BenefitFields, NumberField, PickMany } from "./BenefitFields";
import { Check, Chips, useAction } from "./shared";
import { LEVEL_ICONS } from "./MembershipCard";

type C = Wire<Catalog>;
export type Level = C["levels"][number];
export type Reward = C["rewards"][number];
export type Offer = C["offers"][number];
export type Stamp = C["cards"][number];
export interface EditorProps<T> { catalog: C; value: T | null; onClose: () => void; onSaved: () => void }

/** A saved moment as the restaurant's own clock shows it. */
export function localMoment(iso: string | null, timeZone: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" }).replace(" ", "T");
}

function Editor({ title, kind, data, busyNote, onClose, onSaved, children }: { title: string; kind: string; data: object; busyNote?: string; onClose: () => void; onSaved: () => void; children: React.ReactNode }) {
  const { busy, run } = useAction();
  const form = `loyalty-${kind}`;
  return (
    <Modal open size="lg" onClose={onClose} title={title} description={busyNote} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" form={form} isLoading={busy}>Save</Button></>}>
      <form id={form} className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => call("/api/loyalty/catalog", "POST", { kind, data }), "Saved").then((ok) => { if (ok) { onSaved(); onClose(); } }); }}>{children}</form>
    </Modal>
  );
}

const TextField = ({ label, value, onChange, max, required, hint }: { label: string; value: string; onChange: (value: string) => void; max: number; required?: boolean; hint?: string }) => (
  <Field label={label} required={required} hint={hint}>{(p) => <input {...p} required={required} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD} />}</Field>
);

function PeriodFields({ value, zone, onChange }: { value: { startsAt: string; endsAt: string }; zone: string; onChange: (change: Partial<{ startsAt: string; endsAt: string }>) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Starts" hint={`Leave empty for now. ${zone} time.`}>{(p) => <input {...p} type="datetime-local" value={value.startsAt} onChange={(e) => onChange({ startsAt: e.target.value })} className={FIELD} />}</Field>
      <Field label="Ends" hint="Leave empty for no end.">{(p) => <input {...p} type="datetime-local" value={value.endsAt} min={value.startsAt || undefined} onChange={(e) => onChange({ endsAt: e.target.value })} className={FIELD} />}</Field>
    </div>
  );
}

const channelOptions = CHANNELS.map((c) => [c, CHANNEL_LABELS[c]] as const);

export function LevelEditor({ catalog, value, onClose, onSaved }: EditorProps<Level>) {
  const [form, setForm] = useState(() => ({
    id: value?.id, name: value?.name ?? "", color: value?.color ?? "#b45309", icon: value?.icon ?? "medal", rank: value?.rank ?? Math.max(0, ...catalog.levels.map((l) => l.rank)) + 1,
    minSpend: value?.minSpend ?? 0, minOrders: value?.minOrders ?? 0, minPoints: value?.minPoints ?? 0, multiplier: value?.multiplier ?? 1, discountPercent: value?.discountPercent ?? 0, birthdayPoints: value?.birthdayPoints ?? 0,
    benefits: value?.benefits ?? [], isActive: value?.isActive ?? true,
  }));
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });
  const number = (key: "minSpend" | "minOrders" | "minPoints" | "multiplier" | "discountPercent" | "birthdayPoints" | "rank", label: string, hint?: string, step: number | "any" = 1, max?: number) => <NumberField label={label} hint={hint} step={step} max={max} value={form[key]} onChange={(n) => set({ [key]: n ?? 0 })} />;
  return (
    <Editor title={value ? `Edit ${value.name}` : "New level"} kind="level" data={{ ...form, benefits: form.benefits.map((b) => b.trim()).filter(Boolean) }} busyNote="Members move at their next order. Use “Apply to all members” to do it now." onClose={onClose} onSaved={onSaved}>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Name" required max={40} value={form.name} onChange={(name) => set({ name })} />
        <div className="grid grid-cols-3 gap-2">
          <Field label="Colour">{(p) => <input {...p} type="color" value={form.color} onChange={(e) => set({ color: e.target.value })} className="h-10 w-full cursor-pointer rounded-xl border border-zinc-200 bg-white p-1" />}</Field>
          <Field label="Icon">{(p) => <select {...p} value={form.icon} onChange={(e) => set({ icon: e.target.value })} className={FIELD}>{LEVEL_ICONS.map((icon) => <option key={icon} value={icon}>{icon[0].toUpperCase() + icon.slice(1)}</option>)}</select>}</Field>
          {number("rank", "Position")}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">{number("minSpend", "Spending needed", "0: not asked for", "any")}{number("minOrders", "Orders needed", "0: not asked for")}{number("minPoints", "Points needed", "Points earned, 0: not asked for")}</div>
      <div className="grid gap-3 sm:grid-cols-3">{number("multiplier", "Points multiplier", "1.5 gives half as many again", "any", 20)}{number("discountPercent", "Discount on every order (%)", undefined, "any", 100)}{number("birthdayPoints", "Extra birthday points")}</div>
      <Field label="Other benefits" hint="One on each line, at most 10. Customers read these.">{(p) => <textarea {...p} rows={3} value={form.benefits.join("\n")} onChange={(e) => set({ benefits: e.target.value.split("\n").slice(0, 10) })} className={FIELD} />}</Field>
      <Check label="Active" checked={form.isActive} onChange={(isActive) => set({ isActive })} />
    </Editor>
  );
}

export function RewardEditor({ catalog, value, onClose, onSaved }: EditorProps<Reward>) {
  const zone = catalog.restaurant.timezone;
  const [form, setForm] = useState(() => ({
    id: value?.id, name: value?.name ?? "", description: value?.description ?? "", imageUrl: value?.imageUrl ?? "", type: (value?.type ?? "PERCENT") as BenefitType, config: (value?.config ?? {}) as BenefitConfig,
    points: value?.points ?? 100, minOrder: value?.minOrder ?? 0, levelIds: value?.levelIds ?? [], channels: (value?.channels ?? []) as Channel[], startsAt: localMoment(value?.startsAt ?? null, zone), endsAt: localMoment(value?.endsAt ?? null, zone),
    quantity: value?.quantity ?? null, perCustomer: value?.perCustomer ?? null, validDays: value?.validDays ?? 30, isActive: value?.isActive ?? true,
  }));
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });
  return (
    <Editor title={value ? `Edit ${value.name}` : "New reward"} kind="reward" data={form} onClose={onClose} onSaved={onSaved}>
      <div className="grid gap-3 sm:grid-cols-2"><TextField label="Name" required max={80} value={form.name} onChange={(name) => set({ name })} /><NumberField required label="Price in points" value={form.points} onChange={(n) => set({ points: n ?? 0 })} /></div>
      <TextField label="Description" max={300} value={form.description} onChange={(description) => set({ description })} />
      <BenefitFields value={form} menu={catalog.menu} onChange={set} />
      <ImageUploadField label="Picture" value={form.imageUrl} onChange={(imageUrl) => set({ imageUrl })} />
      <div className="grid gap-3 sm:grid-cols-2"><NumberField label="Smallest order" step="any" value={form.minOrder} onChange={(n) => set({ minOrder: n ?? 0 })} /><NumberField required label="Days to use it" min={1} max={365} value={form.validDays} onChange={(n) => set({ validDays: n ?? 30 })} hint="Unused rewards give their points back." />
        <NumberField label="How many in total" min={1} hint="Leave empty for no limit." value={form.quantity} onChange={(quantity) => set({ quantity })} /><NumberField label="Per customer" min={1} hint="Leave empty for no limit." value={form.perCustomer} onChange={(perCustomer) => set({ perCustomer })} /></div>
      {catalog.levels.length > 0 && <Chips label="Only for these levels" hint="None chosen: everyone." options={catalog.levels.map((l) => [l.id, l.name] as const)} value={form.levelIds} onChange={(levelIds) => set({ levelIds })} />}
      <Chips label="Kinds of order" hint="None chosen: all." options={channelOptions} value={form.channels} onChange={(channels) => set({ channels })} />
      <PeriodFields value={form} zone={zone} onChange={set} />
      <Check label="Active" checked={form.isActive} onChange={(isActive) => set({ isActive })} />
    </Editor>
  );
}

const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]] as const;
export const windowText = (window: TimeWindow | null) => window ? `${window.days.length && window.days.length < 7 ? DAYS.filter(([d]) => window.days.includes(d)).map(([, name]) => name).join(", ") : "Every day"}, ${window.from} to ${window.to}` : "";

export function OfferEditor({ catalog, value, kind, onClose, onSaved }: EditorProps<Offer> & { kind: "COUPON" | "HAPPY_HOUR" }) {
  const zone = catalog.restaurant.timezone;
  const happy = kind === "HAPPY_HOUR";
  const [form, setForm] = useState(() => ({
    id: value?.id, kind, code: value?.code ?? "", name: value?.name ?? "", description: value?.description ?? "", type: (value?.type ?? "PERCENT") as BenefitType, config: (value?.config ?? {}) as BenefitConfig, minOrder: value?.minOrder ?? 0,
    firstOrderOnly: value?.firstOrderOnly ?? false, birthdayOnly: value?.birthdayOnly ?? false, levelIds: value?.levelIds ?? [], customerIds: value?.customerIds ?? [], channels: (value?.channels ?? []) as Channel[],
    startsAt: localMoment(value?.startsAt ?? null, zone), endsAt: localMoment(value?.endsAt ?? null, zone), window: (value?.window ?? (happy ? { days: [], from: "15:00", to: "18:00" } : null)) as TimeWindow | null,
    usageLimit: value?.usageLimit ?? null, perCustomer: value?.perCustomer ?? null, isActive: value?.isActive ?? true,
  }));
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });
  const { window } = form;
  return (
    <Editor title={value ? `Edit ${value.name}` : happy ? "New happy hour" : "New coupon"} kind="offer" data={form} onClose={onClose} onSaved={onSaved}>
      <div className="grid gap-3 sm:grid-cols-2"><TextField label="Name" required max={80} value={form.name} onChange={(name) => set({ name })} hint="Printed on the bill for a happy hour." />{!happy && <TextField label="Code" required max={40} value={form.code} onChange={(code) => set({ code: code.toUpperCase().replace(/[^A-Z0-9-]/g, "") })} hint="Letters, numbers and dashes." />}</div>
      <TextField label="Description" max={300} value={form.description} onChange={(description) => set({ description })} />
      <BenefitFields value={form} menu={catalog.menu} types={happy ? ["PERCENT", "FIXED"] : undefined} onChange={set} />
      {!happy && <Check label="Only at certain hours" checked={!!window} onChange={(on) => set({ window: on ? { days: [], from: "15:00", to: "18:00" } : null })} />}
      {window && <div className="space-y-3 rounded-xl border border-zinc-200 p-3"><Chips label="Days" hint="None chosen: every day." options={DAYS} value={window.days} onChange={(days) => set({ window: { ...window, days } })} />
        <div className="grid grid-cols-2 gap-3">{(["from", "to"] as const).map((edge) => <Field key={edge} label={edge === "from" ? "From" : "To"} hint={edge === "to" ? "Before the start: runs past midnight." : undefined}>{(p) => <input {...p} type="time" required value={window[edge]} onChange={(e) => set({ window: { ...window, [edge]: e.target.value } })} className={FIELD} />}</Field>)}</div></div>}
      <div className="grid gap-3 sm:grid-cols-3"><NumberField label="Smallest order" step="any" value={form.minOrder} onChange={(n) => set({ minOrder: n ?? 0 })} /><NumberField label="Uses in total" min={1} hint="Empty: no limit." value={form.usageLimit} onChange={(usageLimit) => set({ usageLimit })} /><NumberField label="Uses per customer" min={1} hint="Empty: no limit. A limit needs a known customer." value={form.perCustomer} onChange={(perCustomer) => set({ perCustomer })} /></div>
      <div className="grid sm:grid-cols-2"><Check label="First order only" checked={form.firstOrderOnly} onChange={(firstOrderOnly) => set({ firstOrderOnly })} /><Check label="On the customer's birthday only" checked={form.birthdayOnly} onChange={(birthdayOnly) => set({ birthdayOnly })} /></div>
      {form.customerIds.length > 0 && <p className="text-xs text-zinc-600">Only for {form.customerIds.length} chosen customers. <button type="button" onClick={() => set({ customerIds: [] })} className="cursor-pointer font-semibold underline">Open it to everyone</button></p>}
      {catalog.levels.length > 0 && <Chips label="Only for these levels" hint="None chosen: everyone." options={catalog.levels.map((l) => [l.id, l.name] as const)} value={form.levelIds} onChange={(levelIds) => set({ levelIds })} />}
      <Chips label="Kinds of order" hint="None chosen: all." options={channelOptions} value={form.channels} onChange={(channels) => set({ channels })} />
      <PeriodFields value={form} zone={zone} onChange={set} />
      <Check label="Active" checked={form.isActive} onChange={(isActive) => set({ isActive })} />
    </Editor>
  );
}

export function StampEditor({ catalog, value, onClose, onSaved }: EditorProps<Stamp>) {
  const zone = catalog.restaurant.timezone;
  const [form, setForm] = useState(() => ({
    id: value?.id, name: value?.name ?? "", description: value?.description ?? "", mode: (value?.mode ?? "QUANTITY") as "QUANTITY" | "VISIT", target: value?.target ?? 5, productIds: value?.productIds ?? [], categoryIds: value?.categoryIds ?? [], minOrder: value?.minOrder ?? 0,
    reward: (value?.reward ?? { name: "", type: "FREE_DRINK", config: {} }) as { name: string; type: BenefitType; config: BenefitConfig },
    validDays: value?.validDays ?? null, rewardDays: value?.rewardDays ?? 30, repeatable: value?.repeatable ?? true, startsAt: localMoment(value?.startsAt ?? null, zone), endsAt: localMoment(value?.endsAt ?? null, zone), isActive: value?.isActive ?? true,
  }));
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });
  return (
    <Editor title={value ? `Edit ${value.name}` : "New stamp card"} kind="card" data={form} onClose={onClose} onSaved={onSaved}>
      <div className="grid gap-3 sm:grid-cols-2"><TextField label="Name" required max={80} value={form.name} onChange={(name) => set({ name })} />
        <Field label="A stamp for">{(p) => <select {...p} value={form.mode} onChange={(e) => set({ mode: e.target.value as "QUANTITY" | "VISIT" })} className={FIELD}><option value="QUANTITY">Every matching dish bought</option><option value="VISIT">Every order with a matching dish</option></select>}</Field></div>
      <div className="grid gap-3 sm:grid-cols-2"><NumberField required label="Stamps needed" min={1} max={100} value={form.target} onChange={(n) => set({ target: n ?? 1 })} /><NumberField label="Smallest order" step="any" value={form.minOrder} onChange={(n) => set({ minOrder: n ?? 0 })} /></div>
      <div className="grid gap-3 sm:grid-cols-2"><PickMany label="Dishes that count" options={catalog.menu.dishes} value={form.productIds} onChange={(productIds) => set({ productIds })} hint="Leave both empty for every dish." /><PickMany label="Categories that count" options={catalog.menu.categories} value={form.categoryIds} onChange={(categoryIds) => set({ categoryIds })} hint="Free dishes never count." /></div>
      <fieldset className="space-y-3 rounded-xl border border-zinc-200 p-3"><legend className="px-1 text-xs font-bold text-zinc-700">Reward for a full card</legend>
        <TextField label="Reward name" required max={80} value={form.reward.name} onChange={(name) => set({ reward: { ...form.reward, name } })} /><BenefitFields value={form.reward} menu={catalog.menu} onChange={(benefit) => set({ reward: { ...form.reward, ...benefit } })} />
        <NumberField required label="Days to use the reward" min={1} max={365} value={form.rewardDays} onChange={(n) => set({ rewardDays: n ?? 30 })} /></fieldset>
      <NumberField label="Days to fill the card" min={1} hint="Empty: stamps never run out." value={form.validDays} onChange={(validDays) => set({ validDays })} />
      <Check label="Starts again after the reward" checked={form.repeatable} onChange={(repeatable) => set({ repeatable })} />
      <PeriodFields value={form} zone={zone} onChange={set} />
      <Check label="Active" checked={form.isActive} onChange={(isActive) => set({ isActive })} />
    </Editor>
  );
}
