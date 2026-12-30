"use client";

import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Blank, CARD, Field, FIELD, Loading, Problem, Tag } from "@/features/complaints/parts";
import { useFetched } from "@/features/complaints/request";
import { NumberField } from "@/features/loyalty/BenefitFields";
import { Check, Chips, useAction } from "@/features/loyalty/shared";
import { ACTIONS, MESSAGE_CHANNELS, TRIGGERS, type AutomationAction, type AutomationInput, type Conditions, type Trigger } from "@/lib/loyalty/campaigns";
import { CHANNEL_LABELS, CHANNELS } from "@/lib/loyalty/program";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import { at, LANGUAGES, send, WordingFields, type Automations, type CatalogData, type Rights, type Segments } from "./shared";

type Rule = Automations["rules"][number];
const NEW: AutomationInput = { name: "", trigger: "ORDER_COMPLETED", value: null, conditions: { levelIds: [], languages: [], channels: [] }, actions: [], repeat: "ONCE", isActive: false };
const BLANK: Record<AutomationAction["type"], AutomationAction> = {
  AWARD_POINTS: { type: "AWARD_POINTS", points: 50 }, ISSUE_COUPON: { type: "ISSUE_COUPON", offerId: "" }, UNLOCK_REWARD: { type: "UNLOCK_REWARD", rewardId: "" }, NOTIFY_STAFF: { type: "NOTIFY_STAFF", note: "" },
  EMAIL: { type: "EMAIL", subject: "", body: "", ctaLabel: "", ctaUrl: "" }, IN_APP: { type: "IN_APP", subject: "", body: "", ctaLabel: "", ctaUrl: "" }, WHATSAPP: { type: "WHATSAPP", subject: "", body: "", ctaLabel: "", ctaUrl: "", whatsappTemplate: "", whatsappLanguage: "en" },
};

const STARTERS: { label: string; rule: Partial<AutomationInput> }[] = [
  { label: "Reminder after 15 days", rule: { name: "Friendly reminder", trigger: "INACTIVE", value: 15, repeat: "EVERY", conditions: { ...NEW.conditions, everyDays: 30 }, actions: [{ ...BLANK.EMAIL, subject: "We miss you, {{name}}", body: "Hi {{name}},\n\nIt has been a while since your last visit to {{restaurant}}. Come and see what is new." } as AutomationAction] } },
  { label: "Offer after 30 days", rule: { name: "Come back offer", trigger: "INACTIVE", value: 30, repeat: "EVERY", conditions: { ...NEW.conditions, everyDays: 60 }, actions: [BLANK.ISSUE_COUPON] } },
  { label: "Bigger offer after 60 days", rule: { name: "Win back", trigger: "INACTIVE", value: 60, repeat: "EVERY", conditions: { ...NEW.conditions, everyDays: 120 }, actions: [BLANK.ISSUE_COUPON] } },
  { label: "Gift on the fifth order", rule: { name: "Fifth order gift", trigger: "ORDER_COMPLETED", conditions: { ...NEW.conditions, orderCount: 5 }, actions: [BLANK.UNLOCK_REWARD] } },
];

function ActionEditor({ action, catalog, onChange }: { action: AutomationAction; catalog: CatalogData; onChange: (action: AutomationAction) => void }) {
  if (action.type === "AWARD_POINTS") return <NumberField label="Points" min={1} required value={action.points} onChange={(points) => onChange({ ...action, points: points ?? 0 })} />;
  if (action.type === "ISSUE_COUPON") return <Field label="Coupon" required hint="The customer gets it in their Rewards, for one use.">{(p) => <select {...p} required value={action.offerId} onChange={(e) => onChange({ ...action, offerId: e.target.value })} className={FIELD}><option value="">Choose</option>{catalog.offers.filter((o) => o.kind === "COUPON").map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</select>}</Field>;
  if (action.type === "UNLOCK_REWARD") return <Field label="Reward" required hint="Given for free, no points are taken.">{(p) => <select {...p} required value={action.rewardId} onChange={(e) => onChange({ ...action, rewardId: e.target.value })} className={FIELD}><option value="">Choose</option>{catalog.rewards.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}</Field>;
  if (action.type === "NOTIFY_STAFF") return <Field label="Note for management" required>{(p) => <input {...p} required maxLength={300} value={action.note} onChange={(e) => onChange({ ...action, note: e.target.value })} className={FIELD} />}</Field>;
  return <div className="space-y-3"><WordingFields subject={action.subject} body={action.body} onChange={(change) => onChange({ ...action, ...change })} />{action.type === "WHATSAPP" && <Field label="Approved WhatsApp template" hint="Needed by Meta for promotions.">{(p) => <input {...p} dir="ltr" maxLength={100} value={action.whatsappTemplate} onChange={(e) => onChange({ ...action, whatsappTemplate: e.target.value })} className={FIELD} />}</Field>}</div>;
}

function AutomationEditor({ id, start, catalog, segments, rights, onClose, onSaved }: { id: string | null; start: AutomationInput; catalog: CatalogData; segments: Segments | null; rights: Rights; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(start);
  const { busy, run } = useAction();
  const set = (change: Partial<AutomationInput>) => setForm({ ...form, ...change });
  const when = (change: Partial<Conditions>) => set({ conditions: { ...form.conditions, ...change } });
  const needs = TRIGGERS[form.trigger].value;
  const BLOCK = "space-y-3 rounded-xl border border-zinc-200 p-3";
  const legend = (text: string) => <legend className="px-1 text-xs font-bold text-amber-800">{text}</legend>;
  return (
    <Modal open size="lg" onClose={onClose} title={id ? "Edit automation" : "New automation"} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" form="automation" isLoading={busy} disabled={!form.actions.length}>Save</Button></>}>
      <form id="automation" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => send("/automations", { action: "save", id, data: { ...form, value: needs ? form.value : null } }), "Automation saved").then((ok) => { if (ok) { onSaved(); onClose(); } }); }}>
        {!id && <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">Start from: {STARTERS.map((s) => <button key={s.label} type="button" onClick={() => setForm({ ...NEW, ...s.rule })} className="min-h-9 cursor-pointer rounded-lg border border-zinc-200 px-2.5 font-semibold text-zinc-700 hover:bg-zinc-50">{s.label}</button>)}</div>}
        <Field label="Name" required>{(p) => <input {...p} required maxLength={100} value={form.name} onChange={(e) => set({ name: e.target.value })} className={FIELD} />}</Field>
        <fieldset className={BLOCK}>{legend("WHEN a customer")}
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Does this">{(p) => <select {...p} value={form.trigger} onChange={(e) => set({ trigger: e.target.value as Trigger, value: null })} className={FIELD}>{Object.entries(TRIGGERS).map(([key, t]) => <option key={key} value={key}>{t.label}</option>)}</select>}</Field>
            {needs && <NumberField label={needs === "days" ? "Days" : `Amount (${catalog.restaurant.currency})`} required value={form.value} onChange={(value) => set({ value })} />}</div></fieldset>
        <fieldset className={BLOCK}>{legend("IF")}
          <div className="grid gap-3 sm:grid-cols-3"><NumberField label="Order number" min={1} hint="5: the fifth order." value={form.conditions.orderCount} onChange={(orderCount) => when({ orderCount })} /><NumberField label="Has spent at least" value={form.conditions.minSpend} onChange={(minSpend) => when({ minSpend })} /><NumberField label="At most once in … days" min={1} value={form.conditions.everyDays} onChange={(everyDays) => when({ everyDays })} /></div>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="In the segment">{(p) => <select {...p} value={form.conditions.segmentId ?? ""} onChange={(e) => when({ segmentId: e.target.value || null })} className={FIELD}><option value="">Any</option>{segments?.saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}</Field>
            <Field label="Allows messages by">{(p) => <select {...p} value={form.conditions.consent ?? ""} onChange={(e) => when({ consent: (e.target.value || null) as Conditions["consent"] })} className={FIELD}><option value="">Any or none</option>{Object.entries(MESSAGE_CHANNELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}</Field></div>
          {catalog.levels.length > 0 && <Chips label="Membership level" options={catalog.levels.map((l) => [l.id, l.name] as const)} value={form.conditions.levelIds} onChange={(levelIds) => when({ levelIds })} />}
          <Chips label="Language" options={LANGUAGES} value={form.conditions.languages} onChange={(languages) => when({ languages })} />
          <Chips label="Kind of order" options={CHANNELS.map((c) => [c, CHANNEL_LABELS[c]] as const)} value={form.conditions.channels} onChange={(channels) => when({ channels })} /></fieldset>
        <fieldset className={BLOCK}>{legend("THEN")}
          {form.actions.map((action, i) => <div key={`${action.type}-${i}`} className="space-y-2 rounded-xl bg-zinc-50 p-3"><div className="flex items-center justify-between"><b className="text-xs text-zinc-900">{ACTIONS[action.type]}</b><button type="button" aria-label={`Remove ${ACTIONS[action.type]}`} onClick={() => set({ actions: form.actions.filter((_, n) => n !== i) })} className="grid h-9 w-9 cursor-pointer place-items-center text-rose-700"><Trash2 className="h-3.5 w-3.5" /></button></div><ActionEditor action={action} catalog={catalog} onChange={(next) => set({ actions: form.actions.map((a, n) => (n === i ? next : a)) })} /></div>)}
          {form.actions.length < 5 && <select aria-label="Add an action" value="" onChange={(e) => e.target.value && set({ actions: [...form.actions, BLANK[e.target.value as AutomationAction["type"]]] })} className={FIELD}><option value="">Add an action…</option>{Object.entries(ACTIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}</fieldset>
        <Field label="For each customer">{(p) => <select {...p} value={form.repeat} onChange={(e) => set({ repeat: e.target.value as "ONCE" | "EVERY" })} className={FIELD}><option value="ONCE">Once only</option><option value="EVERY">Every time it happens</option></select>}</Field>
        <Check label="Switched on" hint={rights.approve ? "Only things that happen from now on count." : "Someone who may approve campaigns has to switch it on."} disabled={!rights.approve} checked={form.isActive} onChange={(isActive) => set({ isActive })} />
      </form>
    </Modal>
  );
}

export function AutomationsTab({ catalog, segments, rights, zone }: { catalog: CatalogData; segments: Segments | null; rights: Rights; zone: string }) {
  const { data, error, refresh } = useFetched<Automations>("/api/campaigns/automations", TOPICS.campaigns);
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const { busy, run } = useAction();
  const act = (body: object, done: string) => void run(() => send("/automations", body), done).then(refresh);
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const sentence = (r: Rule) => {
    const t = TRIGGERS[r.trigger as Trigger];
    return `${t.label}${r.value !== null && t.value ? ` ${r.value.toLocaleString()}${t.value === "days" ? " days" : ""}` : ""}${r.conditions.orderCount ? `, ${r.repeat === "EVERY" ? "every" : "order number"} ${r.conditions.orderCount}${r.repeat === "EVERY" ? " orders" : ""}` : ""}`;
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="max-w-xl text-xs text-zinc-500">Things that happen by themselves. A gift from an automation never sets off another automation.</p>{rights.manage && <Button size="sm" className="h-9" onClick={() => setEditing("new")} leftIcon={<Plus className="h-3.5 w-3.5" />}>New automation</Button>}</div>
      {!data.rules.length ? <Blank>No automations yet.</Blank> : <ul className="motion-stagger grid gap-3 lg:grid-cols-2">{data.rules.map((r) => (
        <li key={r.id} className={cn(CARD, "min-w-0 space-y-2 !p-4 text-xs", !r.isActive && "border-dashed")}>
          <div className="flex items-start justify-between gap-2"><h3 className="text-sm font-bold break-words text-zinc-900">{r.name}</h3><Tag>{r.isActive ? "On" : "Off"}</Tag></div>
          <p className="text-zinc-700"><b>When:</b> {sentence(r)}</p><p className="text-zinc-700"><b>Then:</b> {r.actions.map((a) => ACTIONS[a.type]).join(", ")}</p>
          <p className="text-zinc-500">Ran {r.runs} times{r.lastRunAt && `, last ${at(r.lastRunAt, zone)}`}{r.problems > 0 && <b className="text-rose-700"> · {r.problems} with a problem</b>}</p>
          <div className="flex flex-wrap gap-1.5 border-t border-zinc-100 pt-2">{(r.isActive || rights.approve) && <Button size="sm" variant="outline" className="h-9" disabled={busy} onClick={() => act({ action: "switch", id: r.id, isActive: !r.isActive }, r.isActive ? "Switched off" : "Switched on")}>{r.isActive ? "Switch off" : "Switch on"}</Button>}{rights.manage && <Button size="sm" variant="outline" className="h-9" onClick={() => setEditing(r)}>Edit</Button>}{rights.manage && r.runs === 0 && <Button size="sm" variant="ghost" className="h-9 text-rose-700" disabled={busy} onClick={() => window.confirm(`Delete "${r.name}"?`) && act({ action: "delete", id: r.id }, "Deleted")}>Delete</Button>}</div>
        </li>
      ))}</ul>}
      <section className={CARD}><h2 className="text-sm font-bold text-zinc-900">What happened</h2>{!data.history.length ? <p className="mt-2 text-xs text-zinc-500">Nothing has run yet.</p> : <ul className="mt-2 divide-y divide-zinc-100 text-xs">{data.history.map((h) => <li key={h.id} className="flex items-start justify-between gap-3 py-2"><span className="min-w-0"><b className="break-words text-zinc-900">{h.automation}</b> for {h.customer}<span className="block break-words text-zinc-500">{h.detail}</span></span><span className="shrink-0 text-right">{h.status === "PROBLEM" && <Tag>Problem</Tag>}<span className="block text-[11px] text-zinc-500">{at(h.at, zone)}</span></span></li>)}</ul>}</section>
      {editing && <AutomationEditor id={editing === "new" ? null : editing.id} start={editing === "new" ? NEW : { name: editing.name, trigger: editing.trigger as Trigger, value: editing.value, conditions: editing.conditions as Conditions, actions: editing.actions as AutomationAction[], repeat: editing.repeat as "ONCE", isActive: editing.isActive }} catalog={catalog} segments={segments} rights={rights} onClose={() => setEditing(null)} onSaved={() => void refresh()} />}
    </div>
  );
}
