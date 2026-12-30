"use client";

import React, { useDeferredValue, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Field, FIELD, Problem } from "@/features/complaints/parts";
import { messageOf, useFetched } from "@/features/complaints/request";
import { Chips, flip, useAction } from "@/features/loyalty/shared";
import { benefitText } from "@/features/loyalty/BenefitFields";
import { CAMPAIGN_TYPES, campaignSchema, MESSAGE_CHANNELS, type Audience, type CampaignContent, type MessageChannel } from "@/lib/loyalty/campaigns";
import { TEMPLATE_KINDS, type TemplateKind } from "@/lib/loyalty/templates";
import { cn, formatCurrency } from "@/lib/utils";
import { at, LANGUAGES, MessagePreview, send, WordingFields, type Campaign, type CatalogData, type Design, type Preview, type Rights, type Segments, type Templates } from "./shared";
import type { Wire } from "@/features/complaints/request";
import type { AudiencePreview } from "@/services/campaigns/audience.service";
import type { findCustomers } from "@/services/campaigns/library.service";

type Step = 0 | 1 | 2 | 3 | 4;
const STEPS = ["Information", "Audience", "Content", "Schedule", "Review"] as const;
type Reach = Wire<AudiencePreview>;
type Person = Awaited<ReturnType<typeof findCustomers>>[number];

function CustomerPicker({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  const [search, setSearch] = useState("");
  const [known, setKnown] = useState<Record<string, string>>({});
  const { data, error, refresh } = useFetched<Person[]>(`/api/campaigns/audience?${new URLSearchParams({ view: "customers", search: useDeferredValue(search) })}`, []);
  const label = (p: Person) => p.name ?? p.email ?? p.phone ?? "Customer";
  return (
    <div className="space-y-2 text-xs">
      <input type="search" aria-label="Search customers" placeholder="Search by name, phone or email" value={search} onChange={(e) => setSearch(e.target.value)} className={FIELD} />
      {error && <Problem text={error} retry={refresh} />}
      <ul className="max-h-56 divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200">{data?.map((p) => <li key={p.id}><label className="flex min-h-10 cursor-pointer items-center gap-2 px-3 py-1.5"><input type="checkbox" checked={value.includes(p.id)} onChange={() => { setKnown({ ...known, [p.id]: label(p) }); onChange(flip(value, p.id)); }} className="h-4 w-4 accent-amber-600" /><span className="min-w-0 break-words"><b className="text-zinc-900">{label(p)}</b> <span className="text-zinc-500">{p.phone ?? p.email}</span></span></label></li>)}{data?.length === 0 && <li className="px-3 py-4 text-center text-zinc-500">Nobody matches.</li>}</ul>
      <p className="font-semibold text-zinc-700">{value.length} chosen{value.length > 0 && <button type="button" onClick={() => onChange([])} className="ml-2 cursor-pointer underline">Clear</button>}</p>
    </div>
  );
}

export function CampaignBuilder({ campaign, catalog, segments, templates, designs, rights, onClose, onSaved }: {
  campaign: Campaign | null; catalog: CatalogData; segments: Segments | null; templates: Templates | null; designs: Design[]; rights: Rights; onClose: () => void; onSaved: () => void;
}) {
  const [step, setStep] = useState<Step>(0);
  const [id, setId] = useState(campaign?.id ?? null);
  const [form, setForm] = useState(() => ({
    name: campaign?.name ?? "", type: (campaign?.type ?? "PROMOTION") as keyof typeof CAMPAIGN_TYPES, description: campaign?.description ?? "", objective: campaign?.objective ?? "",
    audience: (campaign?.audience ?? { mode: "ALL", levelIds: [], customerIds: [] }) as Audience, channels: (campaign?.channels ?? ["EMAIL"]) as MessageChannel[],
    content: (campaign?.content ?? { subject: "", body: "", ctaLabel: "", ctaUrl: "", whatsappTemplate: "", whatsappLanguage: "en" }) as CampaignContent,
    offerId: campaign?.offerId ?? null, designId: campaign?.designId ?? null, scheduledFor: campaign?.scheduledFor ?? "", repeat: (campaign?.repeat ?? null) as "WEEKLY" | "MONTHLY" | null,
  }));
  const [timed, setTimed] = useState(!!campaign?.scheduledFor);
  const [problem, setProblem] = useState("");
  const [reach, setReach] = useState<Reach | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const { busy, run } = useAction();
  const set = (change: Partial<typeof form>) => { setForm({ ...form, ...change }); setProblem(""); };
  const content = (change: Partial<CampaignContent>) => set({ content: { ...form.content, ...change } });
  const { audience } = form;
  const zone = catalog.restaurant.timezone;
  const data = { ...form, scheduledFor: timed ? form.scheduledFor : "", repeat: timed ? form.repeat : null };
  const coupons = catalog.offers.filter((o) => o.kind === "COUPON" && (o.isActive || o.id === form.offerId));
  const coupon = coupons.find((o) => o.id === form.offerId);
  const design = designs.find((d) => d.id === form.designId);
  const segmentValue = audience.segmentId ? `s:${audience.segmentId}` : audience.rules?.preset ? `p:${audience.rules.preset}` : "";

  const reachKey = step === 1 || step === 4 ? JSON.stringify([audience, form.channels]) : "";
  useEffect(() => {
    if (!reachKey) return;
    let current = true;
    const [who, channels] = JSON.parse(reachKey);
    const timer = setTimeout(() => void send<Reach>("/audience", { action: "preview", audience: who, channels }).then((r) => current && setReach(r), () => current && setReach(null)), 250);
    return () => { current = false; clearTimeout(timer); };
  }, [reachKey]);
  const showPreview = () => send<Preview>("/templates", { action: "preview", data: { subject: form.content.subject, body: form.content.body, ctaLabel: form.content.ctaLabel, ctaUrl: form.content.ctaUrl, designId: form.designId, offerId: form.offerId } }).then(setPreview, (e) => setProblem(messageOf(e)));

  /** The first thing on this step that still needs attention. */
  const missing = (n: Step) => {
    const parsed = campaignSchema.safeParse(data);
    if (n === 3 && timed && !form.scheduledFor) return "Choose the date and time.";
    if (parsed.success) return "";
    const STEP_OF: Record<string, Step> = { name: 0, type: 0, description: 0, objective: 0, audience: 1, channels: 2, content: 2, offerId: 2, designId: 2, scheduledFor: 3, repeat: 3 };
    return parsed.error.issues.find((i) => STEP_OF[String(i.path[0])] === n)?.message ?? "";
  };
  const go = (to: Step) => {
    for (let n = step; n < to; n++) { const text = missing(n as Step); if (text) { setStep(n as Step); setProblem(text); return; } }
    setProblem("");
    setStep(to);
    if (to === 4) void showPreview();
  };
  const save = (then?: "submit" | "approve") => run(async () => {
    const saved = await send<{ id: string }>("", { action: "save", id, data });
    setId(saved.id);
    if (then) await send("", { action: "move", id: saved.id, move: "submit" });
    if (then === "approve") await send("", { action: "move", id: saved.id, move: "approve" });
  }, then === "approve" ? (timed ? "Campaign scheduled" : "Campaign approved") : then ? "Sent for approval" : "Draft saved").then((ok) => { if (ok) { onSaved(); onClose(); } });

  const reachView = reach && (
    <div className="rounded-xl border border-zinc-200 p-3 text-xs text-zinc-700" aria-live="polite">
      <p className="font-bold text-zinc-900">{reach.matched.toLocaleString()} customers match</p>
      <ul className="mt-1 space-y-1">{reach.channels.map((c) => <li key={c.channel}><b>{MESSAGE_CHANNELS[c.channel]}: {c.eligible.toLocaleString()} will get it.</b>{c.excluded.length > 0 && ` Left out: ${c.excluded.map((e) => `${e.count} ${e.reason.toLowerCase()}`).join(", ")}.`}</li>)}</ul>
    </div>
  );

  return (
    <Modal open size="xl" onClose={onClose} title={id ? "Edit campaign" : "New campaign"}
      footer={<>
        <Button variant="outline" disabled={step === 0} onClick={() => go((step - 1) as Step)}>Back</Button>
        <Button variant="outline" isLoading={busy} disabled={!campaignSchema.safeParse(data).success} onClick={() => void save()}>Save draft</Button>
        {step < 4 ? <Button onClick={() => go((step + 1) as Step)}>Next</Button> : <><Button variant={rights.approve ? "outline" : "primary"} isLoading={busy} onClick={() => void save("submit")}>Ask for approval</Button>{rights.approve && <Button isLoading={busy} onClick={() => window.confirm(timed ? `Approve and schedule for ${form.scheduledFor.replace("T", " ")}?` : "Approve and start sending now?") && void save("approve")}>{timed ? "Approve and schedule" : "Approve and send"}</Button>}</>}
      </>}>
      <div className="space-y-4">
        <ol className="grid grid-cols-5 gap-1 text-[11px]">{STEPS.map((name, i) => <li key={name}><button type="button" aria-current={i === step ? "step" : undefined} onClick={() => go(i as Step)} className={cn("w-full cursor-pointer border-t-4 pt-1.5 text-left font-semibold", i <= step ? "border-amber-600 text-zinc-900" : "border-zinc-200 text-zinc-500")}><span className="block">{i + 1}</span><span className="block break-words max-[420px]:text-[10px]">{name}</span></button></li>)}</ol>
        {problem && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">{problem}</p>}

        {step === 0 && <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Name" required>{(p) => <input {...p} maxLength={100} value={form.name} onChange={(e) => set({ name: e.target.value })} className={FIELD} />}</Field>
            <Field label="Type">{(p) => <select {...p} value={form.type} onChange={(e) => set({ type: e.target.value as typeof form.type })} className={FIELD}>{Object.entries(CAMPAIGN_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}</Field></div>
          <Field label="Goal" hint="For example: 20 more lunch orders this week.">{(p) => <input {...p} maxLength={200} value={form.objective} onChange={(e) => set({ objective: e.target.value })} className={FIELD} />}</Field>
          <Field label="Note for your team" hint="Customers never see this.">{(p) => <textarea {...p} rows={3} maxLength={500} value={form.description} onChange={(e) => set({ description: e.target.value })} className={FIELD} />}</Field>
        </div>}

        {step === 1 && <div className="space-y-3">
          <Field label="Who gets it" hint="Only customers who allowed these messages are ever contacted.">{(p) => <select {...p} value={audience.mode} onChange={(e) => set({ audience: { mode: e.target.value as Audience["mode"], levelIds: [], customerIds: [] } })} className={FIELD}><option value="ALL">Everyone who allows these messages</option><option value="SEGMENT">A customer segment</option><option value="LEVELS">Membership levels</option><option value="SELECTED">Chosen customers</option></select>}</Field>
          {audience.mode === "SEGMENT" && <Field label="Segment">{(p) => <select {...p} value={segmentValue} onChange={(e) => { const [kind, key] = [e.target.value.slice(0, 1), e.target.value.slice(2)]; set({ audience: { ...audience, segmentId: kind === "s" ? key : null, rules: kind === "p" ? { match: "ALL", preset: key as never } : null } }); }} className={FIELD}><option value="">Choose</option>
            {!!segments?.saved.length && <optgroup label="Your segments">{segments.saved.map((s) => <option key={s.id} value={`s:${s.id}`}>{s.name} ({s.customers})</option>)}</optgroup>}<optgroup label="Ready-made">{segments?.presets.map((s) => <option key={s.preset} value={`p:${s.preset}`}>{s.name} ({s.customers})</option>)}</optgroup></select>}</Field>}
          {audience.mode === "LEVELS" && <Chips label="Levels" options={catalog.levels.map((l) => [l.id, `${l.name} (${l.members})`] as const)} value={audience.levelIds} onChange={(levelIds) => set({ audience: { ...audience, levelIds } })} hint={catalog.levels.length ? undefined : "There are no levels yet."} />}
          {audience.mode === "SELECTED" && <CustomerPicker value={audience.customerIds} onChange={(customerIds) => set({ audience: { ...audience, customerIds } })} />}
          {reachView}
        </div>}

        {step === 2 && <div className="space-y-4">
          <Chips label="Send by" options={Object.entries(MESSAGE_CHANNELS) as [MessageChannel, string][]} value={form.channels} onChange={(channels) => set({ channels })} />
          <Field label="Start from a template">{(p) => <select {...p} value="" onChange={(e) => { const [kind, i] = e.target.value.split(":"); const t = kind === "s" ? templates?.saved[+i] : templates?.starters[+i]; if (t) content({ subject: t.subject, body: t.body }); }} className={FIELD}><option value="">Choose to fill in the text</option>
            {!!templates?.saved.length && <optgroup label="Your templates">{templates.saved.map((t, i) => <option key={t.id} value={`s:${i}`}>{t.name}</option>)}</optgroup>}{LANGUAGES.map(([language, label]) => <optgroup key={language} label={label}>{templates?.starters.map((t, i) => t.language === language && <option key={i} value={`t:${i}`}>{TEMPLATE_KINDS[t.kind as TemplateKind]}</option>)}</optgroup>)}</select>}</Field>
          <WordingFields subject={form.content.subject} body={form.content.body} onChange={content} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Coupon" hint={coupon ? benefitText(coupon.type, coupon.config, catalog) : "Orders that use it are counted as this campaign's results."}>{(p) => <select {...p} value={form.offerId ?? ""} onChange={(e) => set({ offerId: e.target.value || null })} className={FIELD}><option value="">None</option>{coupons.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}</select>}</Field>
            <Field label="Design from Marketing Studio" hint={designs.length ? undefined : "No saved designs yet."}>{(p) => <select {...p} value={form.designId ?? ""} onChange={(e) => set({ designId: e.target.value || null })} className={FIELD}><option value="">None</option>{designs.map((d) => <option key={d.id} value={d.id}>{d.name}{d.imageUrl ? "" : " (no picture yet)"}</option>)}</select>}</Field>
            <Field label="Button text">{(p) => <input {...p} dir="auto" maxLength={40} value={form.content.ctaLabel} onChange={(e) => content({ ctaLabel: e.target.value })} placeholder="Order now" className={FIELD} />}</Field>
            <Field label="Button link" hint="Leave empty for your own ordering page.">{(p) => <input {...p} dir="ltr" maxLength={500} value={form.content.ctaUrl} onChange={(e) => content({ ctaUrl: e.target.value })} placeholder="https://" className={FIELD} />}</Field>
          </div>
          {design && <div className="flex flex-wrap items-start gap-3 rounded-xl border border-zinc-200 p-3 text-xs">
            {/* eslint-disable-next-line @next/next/no-img-element -- saved designs are served as they are */}
            {design.imageUrl && <img src={design.imageUrl} alt="" className="h-24 w-24 rounded-lg object-cover" />}
            <div className="min-w-0 flex-1 space-y-2"><p dir="auto" className="font-semibold break-words text-zinc-900">{design.data.headline}</p>{design.data.caption && <Button size="sm" variant="outline" onClick={() => content({ subject: design.data.headline || form.content.subject, body: design.data.caption!.whatsapp || design.data.caption!.description, ctaLabel: (design.data.cta || form.content.ctaLabel).slice(0, 40) })}>Use this design&apos;s text</Button>}</div></div>}
          <p className="text-[11px] text-zinc-500">Pictures and AI texts are made in <Link href="/dashboard/marketing" className="font-semibold underline">Marketing Studio</Link>. You can always write everything by hand here.</p>
          {form.channels.includes("WHATSAPP") && <div className="grid gap-3 rounded-xl border border-zinc-200 p-3 sm:grid-cols-[1fr_8rem]"><Field label="Approved WhatsApp template" hint="Meta only delivers promotions through a template it approved. It needs two text variables: the name and the message.">{(p) => <input {...p} dir="ltr" maxLength={100} value={form.content.whatsappTemplate} onChange={(e) => content({ whatsappTemplate: e.target.value })} className={FIELD} />}</Field><Field label="Its language">{(p) => <input {...p} dir="ltr" maxLength={12} value={form.content.whatsappLanguage} onChange={(e) => content({ whatsappLanguage: e.target.value })} className={FIELD} />}</Field></div>}
          <Button size="sm" variant="outline" disabled={!form.content.subject || !form.content.body} onClick={() => void showPreview()}>Preview</Button>
          {preview && <MessagePreview preview={preview} channels={form.channels} />}
        </div>}

        {step === 3 && <div className="space-y-3 text-xs">
          {([[false, "As soon as it is approved"], [true, "At a date and time"]] as const).map(([value, label]) => <label key={label} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-zinc-200 px-3 font-semibold"><input type="radio" name="when" checked={timed === value} onChange={() => { setTimed(value); setProblem(""); }} className="h-4 w-4 accent-amber-600" />{label}</label>)}
          {timed && <div className="grid gap-3 sm:grid-cols-2"><Field label="Date and time" required hint={`${zone} time. It is now ${at(new Date().toISOString(), zone)} there.`}>{(p) => <input {...p} type="datetime-local" value={form.scheduledFor} onChange={(e) => set({ scheduledFor: e.target.value })} className={FIELD} />}</Field>
            <Field label="Repeat">{(p) => <select {...p} value={form.repeat ?? ""} onChange={(e) => set({ repeat: (e.target.value || null) as typeof form.repeat })} className={FIELD}><option value="">Once</option><option value="WEEKLY">Every week</option><option value="MONTHLY">Every month</option></select>}</Field></div>}
        </div>}

        {step === 4 && <div className="space-y-4 text-xs">
          <dl className="grid gap-2 text-zinc-600 sm:grid-cols-2 [&_dd]:font-semibold [&_dd]:break-words [&_dd]:text-zinc-900">
            <div><dt>Campaign</dt><dd>{form.name} · {CAMPAIGN_TYPES[form.type]}</dd></div><div><dt>Sent by</dt><dd>{form.channels.map((c) => MESSAGE_CHANNELS[c]).join(", ")}</dd></div>
            <div><dt>When</dt><dd>{timed ? `${form.scheduledFor.replace("T", " ")} (${zone})${form.repeat ? `, then every ${form.repeat === "WEEKLY" ? "week" : "month"}` : ""}` : "As soon as it is approved"}</dd></div>
            <div><dt>Coupon</dt><dd>{coupon ? `${coupon.code}: ${benefitText(coupon.type, coupon.config, catalog)}${coupon.minOrder ? `, orders over ${formatCurrency(coupon.minOrder, catalog.restaurant.currency)}` : ""}` : "None"}</dd></div>
          </dl>
          {reachView}{preview && <MessagePreview preview={preview} channels={form.channels} />}
          <p className="text-zinc-500">Everyone&apos;s permission is checked again right before their message goes out.</p>
        </div>}
      </div>
    </Modal>
  );
}
