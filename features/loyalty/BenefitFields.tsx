"use client";

import React from "react";
import { Field, FIELD } from "@/features/complaints/parts";
import type { Wire } from "@/features/complaints/request";
import { BENEFIT_TYPES, describeBenefit, FREE_ITEM_TYPES, type BenefitConfig, type BenefitType } from "@/lib/loyalty/benefits";
import { formatCurrency } from "@/lib/utils";
import type { Catalog } from "@/services/loyalty/catalog.service";
import { flip } from "./shared";

export type Menu = Wire<Catalog>["menu"];
export interface Benefit { type: BenefitType; config: BenefitConfig }

/** A number input that is empty when there is no value, so a limit can be left out. */
export function NumberField({ label, value, onChange, min = 0, max, step = 1, hint, required, className }: { label: string; value: number | null | undefined; onChange: (value: number | null) => void; min?: number; max?: number; step?: number | "any"; hint?: string; required?: boolean; className?: string }) {
  return <Field label={label} hint={hint} required={required} className={className}>{(p) => <input {...p} type="number" min={min} max={max} step={step} required={required} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} className={FIELD} />}</Field>;
}

export function PickMany({ label, options, value, onChange, hint }: { label: string; options: { id: string; name: string }[]; value: string[]; onChange: (value: string[]) => void; hint: string }) {
  const nameOf = (id: string) => options.find((o) => o.id === id)?.name ?? "Removed item";
  return (
    <div className="space-y-1.5">
      <Field label={label} hint={hint}>{(p) => <select {...p} value="" onChange={(e) => e.target.value && onChange(flip(value, e.target.value))} className={FIELD}><option value="">Add…</option>{options.filter((o) => !value.includes(o.id)).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}</Field>
      {value.length > 0 && <ul className="flex flex-wrap gap-1.5">{value.map((id) => <li key={id}><button type="button" onClick={() => onChange(flip(value, id))} aria-label={`Remove ${nameOf(id)}`} className="min-h-8 cursor-pointer rounded-full bg-zinc-100 px-3 text-[11px] font-semibold text-zinc-700">{nameOf(id)} ×</button></li>)}</ul>}
    </div>
  );
}

/** Everything that defines what a customer gets, for rewards, coupons, happy hours and stamp cards. */
export function BenefitFields({ value, onChange, menu, types }: { value: Benefit; onChange: (value: Benefit) => void; menu: Menu; types?: BenefitType[] }) {
  const { type, config } = value;
  const set = (change: Partial<Record<keyof BenefitConfig, unknown>>) => {
    const next = { ...config, ...change } as Record<string, unknown>;
    for (const key of Object.keys(next)) if (next[key] === null || next[key] === "" || (Array.isArray(next[key]) && !next[key].length)) delete next[key];
    onChange({ type, config: next as BenefitConfig });
  };
  const limitedTo = (
    <div className="grid gap-3 sm:grid-cols-2">
      <PickMany label="Only these dishes" options={menu.dishes} value={config.productIds ?? []} onChange={(productIds) => set({ productIds })} hint="Leave empty for all." />
      <PickMany label="Only these categories" options={menu.categories} value={config.categoryIds ?? []} onChange={(categoryIds) => set({ categoryIds })} hint="Leave empty for all." />
    </div>
  );
  const dish = menu.dishes.find((d) => d.id === config.menuItemId);
  const extras = [...new Map(menu.dishes.flatMap((d) => d.modifiers).map((m) => [m.id, m])).values()];
  return (
    <div className="space-y-3">
      <Field label="What the customer gets">{(p) => <select {...p} value={type} onChange={(e) => onChange({ type: e.target.value as BenefitType, config: e.target.value === "BUY_X_GET_Y" ? { buy: 1, get: 1 } : {} })} className={FIELD}>{(types ?? (Object.keys(BENEFIT_TYPES) as BenefitType[])).map((t) => <option key={t} value={t}>{BENEFIT_TYPES[t]}</option>)}</select>}</Field>
      {type === "PERCENT" && <div className="grid gap-3 sm:grid-cols-2"><NumberField required label="Percent off" min={0.01} max={100} step="any" value={config.percent} onChange={(percent) => set({ percent })} /><NumberField label="At most" step="any" hint="The largest discount in money. Leave empty for none." value={config.maxDiscount} onChange={(maxDiscount) => set({ maxDiscount })} /></div>}
      {type === "FIXED" && <NumberField required label="Amount off" step="any" value={config.amount} onChange={(amount) => set({ amount })} />}
      {(type === "PERCENT" || type === "FIXED") && limitedTo}
      {type === "FREE_COMBO" && <Field label="Combo" required>{(p) => <select {...p} required value={config.comboDealId ?? ""} onChange={(e) => set({ comboDealId: e.target.value })} className={FIELD}><option value="">Choose</option>{menu.combos.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>}
      {FREE_ITEM_TYPES.includes(type) && type !== "FREE_COMBO" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Free dish" required hint="It is cooked, taken from stock and costed like any other dish.">{(p) => <select {...p} required value={config.menuItemId ?? ""} onChange={(e) => set({ menuItemId: e.target.value, variantId: null })} className={FIELD}><option value="">Choose</option>{menu.dishes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}</Field>
          {!!dish?.variants.length && <Field label="Size">{(p) => <select {...p} value={config.variantId ?? ""} onChange={(e) => set({ variantId: e.target.value })} className={FIELD}><option value="">Any size</option>{dish.variants.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>}</Field>}
          <NumberField label="How many" min={1} max={20} value={config.quantity ?? 1} onChange={(quantity) => set({ quantity })} />
        </div>
      )}
      {type === "FREE_ADDON" && <Field label="Add-on" hint="Leave empty for the dearest add-on on the order.">{(p) => <select {...p} value={config.modifierId ?? ""} onChange={(e) => set({ modifierId: e.target.value })} className={FIELD}><option value="">Any add-on</option>{extras.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}</Field>}
      {(type === "FREE_UPGRADE" || type === "FREE_ADDON") && limitedTo}
      {type === "BUY_X_GET_Y" && <><div className="grid grid-cols-2 gap-3"><NumberField required label="Buy" min={1} max={50} value={config.buy} onChange={(buy) => set({ buy })} /><NumberField required label="Get free" min={1} max={50} value={config.get} onChange={(get) => set({ get })} /></div>{limitedTo}<PickMany label="Free dishes" options={menu.dishes} value={config.getProductIds ?? []} onChange={(getProductIds) => set({ getProductIds })} hint="Leave empty to give the cheapest of the same dishes." /></>}
      {type === "CUSTOM" && <Field label="Tell your staff what to give" required hint="Nothing is taken off the bill for this one.">{(p) => <input {...p} required maxLength={300} value={config.note ?? ""} onChange={(e) => set({ note: e.target.value })} className={FIELD} />}</Field>}
    </div>
  );
}

export const benefitText = (type: string, config: unknown, catalog: Pick<Wire<Catalog>, "menu" | "restaurant">) =>
  describeBenefit(type, config as BenefitConfig, (n) => formatCurrency(n, catalog.restaurant.currency), (id) => catalog.menu.dishes.find((d) => d.id === id)?.name ?? catalog.menu.combos.find((c) => c.id === id)?.name);
