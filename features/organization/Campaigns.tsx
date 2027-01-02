"use client";

import React, { useState } from "react";
import { Copy, Plus, QrCode, Sparkles } from "lucide-react";
import QRCode from "qrcode";
import { useUnsaved } from "@/components/navigation/unsaved";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { Panel } from "@/features/analytics/shared";
import { call, messageOf } from "@/features/complaints/request";
import { FormModal, type FormSpec } from "@/features/inventory/FormModal";
import { PageShell, Status } from "@/features/inventory/parts";
import { Chips } from "@/features/loyalty/shared";
import { CAMPAIGN_TYPES, MESSAGE_CHANNELS, type CampaignMove, type MessageChannel } from "@/lib/loyalty/campaigns";
import { PRESETS } from "@/lib/loyalty/segments";
import { TEMPLATE_KINDS } from "@/lib/loyalty/templates";
import { formatCurrency } from "@/lib/utils";
import type { campaignsResource } from "@/services/organization/campaigns.service";
import { at, BranchPicker, ORG_API, useOffice, type Read, type ScreenProps } from "./shared";

type Data = Read<typeof campaignsResource>;
type Run = (action: string, input: unknown, done?: string) => Promise<boolean>;
const SELECT = "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900";
const AREA = "w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900";
const MOVES: Record<CampaignMove, string> = { submit: "Send for approval", approve: "Approve", reject: "Back to draft", pause: "Pause", resume: "Go on", cancel: "Cancel", retry: "Try again" } as Record<CampaignMove, string>;
const LANGUAGES = { en: "English", roman: "Roman Urdu", ur: "Urdu" } as const;
const unique = (values: (string | null)[]) => [...new Set(values.filter((v): v is string => !!v))].sort();

const Choice = ({ label: text, value, onChange, children, required }: { label: string; value: string; onChange: (value: string) => void; children: React.ReactNode; required?: boolean }) => <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">{text}</span><select className={SELECT} required={required} value={value} onChange={(e) => onChange(e.target.value)}>{children}</select></label>;

function CampaignForm({ data, currency, run, onClose }: { data: Data; currency: string; run: Run; onClose: () => void }) {
  const [v, setV] = useState({
    name: "", type: "PROMOTION", channels: ["EMAIL"] as MessageChannel[], scope: "ALL", branchIds: [] as string[], place: "", preset: "", dishId: "", subject: "", body: "", ctaLabel: "", ctaUrl: "", whatsappTemplate: "", scheduledFor: "",
    code: "", couponType: "PERCENT", couponValue: "", minOrder: "", endsAt: "",
  });
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [caption, setCaption] = useState({ busy: false, language: "en", text: "", problem: "" });
  useUnsaved(changed);
  const set = (next: Partial<typeof v>) => { setChanged(true); setV((old) => ({ ...old, ...next })); };
  const places = unique(data.branches.map((b) => (v.scope === "REGION" ? b.region : b.city)));
  const reach = data.branches.filter((b) => v.scope === "ALL" || (v.scope === "BRANCHES" ? v.branchIds.includes(b.id) : (v.scope === "CITY" ? b.city : b.region) === v.place));
  const templates = [...data.templates.saved, ...data.templates.starters];

  const write = async () => {
    setCaption({ ...caption, busy: true, problem: "" });
    try {
      const reply = await call<{ pack: { whatsapp?: string; facebook?: string; instagram?: string }; unverified: string[]; simulated?: boolean }>(`${ORG_API}/campaigns`, "POST", { action: "caption", data: { branchId: reach[0].id, requestId: crypto.randomUUID(), subject: v.subject || v.name, details: v.body, dishId: v.dishId || null, language: caption.language } });
      setCaption((c) => ({ ...c, busy: false, text: reply.pack.whatsapp ?? reply.pack.facebook ?? reply.pack.instagram ?? "", problem: reply.unverified.length ? `Check these numbers, they are not from your data: ${reply.unverified.join(", ")}` : "" }));
    } catch (error) { setCaption((c) => ({ ...c, busy: false, problem: messageOf(error) })); }
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const ok = await run("create", {
      name: v.name, type: v.type, channels: v.channels, target: { scope: v.scope, branchIds: v.scope === "BRANCHES" ? v.branchIds : [], place: v.place }, preset: v.preset || null, dishId: v.dishId || null, scheduledFor: v.scheduledFor,
      content: { subject: v.subject, body: v.body, ctaLabel: v.ctaLabel, ctaUrl: v.ctaUrl, whatsappTemplate: v.whatsappTemplate },
      coupon: v.code ? { code: v.code, type: v.couponType, value: Number(v.couponValue), minOrder: Number(v.minOrder || 0), endsAt: v.endsAt } : null,
    }, "Campaign prepared");
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal open onClose={onClose} size="xl" title="New campaign" description="Every branch gets its own draft. Nothing is sent before it is approved, and only to people who allowed it.">
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Name" required maxLength={100} value={v.name} onChange={(e) => set({ name: e.target.value })} />
          <Choice label="Kind" value={v.type} onChange={(type) => set({ type })}>{Object.entries(CAMPAIGN_TYPES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Choice>
          <Choice label="Branches" value={v.scope} onChange={(scope) => set({ scope, place: "" })}><option value="ALL">All branches</option><option value="BRANCHES">Chosen branches</option><option value="CITY">A city</option><option value="REGION">A region</option></Choice>
          {(v.scope === "CITY" || v.scope === "REGION") && <Choice label={v.scope === "CITY" ? "City" : "Region"} required value={v.place} onChange={(place) => set({ place })}><option value="">Choose…</option>{places.map((p) => <option key={p}>{p}</option>)}</Choice>}
          <Choice label="Guests" value={v.preset} onChange={(preset) => set({ preset })}><option value="">Everybody who allowed it</option>{Object.entries(PRESETS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Choice>
        </div>
        {v.scope === "BRANCHES" && <BranchPicker branches={data.branches} value={v.branchIds} onChange={(branchIds) => set({ branchIds })} />}
        <p className="text-xs text-zinc-500">{reach.length ? `For ${reach.map((b) => b.name).join(", ")}. Somebody known in several branches gets it once.` : "No branch is chosen yet."}</p>
        <Chips label="Send by" options={Object.entries(MESSAGE_CHANNELS) as [MessageChannel, string][]} value={v.channels} onChange={(channels) => set({ channels })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice label="Start from a template" value="" onChange={(index) => { const t = templates[Number(index)]; if (t) set({ subject: t.subject, body: t.body }); }}><option value="">Choose…</option>{templates.map((t, i) => <option key={i} value={i}>{"name" in t ? t.name : TEMPLATE_KINDS[t.kind]}, {LANGUAGES[t.language as keyof typeof LANGUAGES] ?? t.language}</option>)}</Choice>
          <Choice label="Dish" value={v.dishId} onChange={(dishId) => set({ dishId })}><option value="">None</option>{data.dishes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Choice>
        </div>
        <Input label="Subject" required maxLength={150} value={v.subject} onChange={(e) => set({ subject: e.target.value })} />
        <label className="block space-y-1.5"><span className="text-xs font-semibold text-zinc-700">Message</span><textarea required rows={6} maxLength={3000} dir="auto" className={AREA} value={v.body} onChange={(e) => set({ body: e.target.value })} /><span className="block text-xs text-zinc-500">{"{{name}}, {{restaurant}}, {{address}}, {{phone}}, {{link}}, {{menu}}"}{v.dishId && ", {{dish}}, {{price}}"}{v.code && ", {{coupon}}"} are filled in by each branch.</span></label>
        <details className="rounded-xl border border-zinc-200 p-3"><summary className="cursor-pointer text-xs font-semibold text-zinc-800">Let Gemini write a text</summary><div className="mt-3 space-y-2"><div className="flex flex-wrap items-end gap-2"><select aria-label="Language" className={`${SELECT} w-auto`} value={caption.language} onChange={(e) => setCaption({ ...caption, language: e.target.value })}>{Object.entries(LANGUAGES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select><Button variant="outline" leftIcon={<Sparkles className="h-3.5 w-3.5" />} isLoading={caption.busy} disabled={!reach.length || !(v.subject || v.name)} onClick={() => void write()}>Write</Button></div>{caption.problem && <p role="alert" className="text-xs font-semibold text-amber-800">{caption.problem}</p>}{caption.text && <><p dir="auto" className="whitespace-pre-wrap rounded-xl bg-zinc-50 p-3 text-xs">{caption.text}</p><Button size="sm" variant="outline" onClick={() => set({ body: caption.text })}>Use this text</Button></>}</div></details>
        <details className="rounded-xl border border-zinc-200 p-3"><summary className="cursor-pointer text-xs font-semibold text-zinc-800">Add a coupon</summary><div className="mt-3 grid gap-3 sm:grid-cols-2"><Input label="Code" value={v.code} maxLength={40} onChange={(e) => set({ code: e.target.value.toUpperCase() })} />{v.code && <><Choice label="Kind" value={v.couponType} onChange={(couponType) => set({ couponType })}><option value="PERCENT">Percent</option><option value="FIXED">Amount, {currency}</option></Choice><Input label="Worth" type="number" min={0} step="any" required value={v.couponValue} onChange={(e) => set({ couponValue: e.target.value })} /><Input label="Smallest order" type="number" min={0} step="any" value={v.minOrder} onChange={(e) => set({ minOrder: e.target.value })} /><Input label="Last day" type="date" value={v.endsAt} onChange={(e) => set({ endsAt: e.target.value })} /></>}</div></details>
        <div className="grid gap-3 sm:grid-cols-2">{v.channels.includes("WHATSAPP") && <Input label="Approved WhatsApp template" value={v.whatsappTemplate} onChange={(e) => set({ whatsappTemplate: e.target.value })} />}<Input label="Button text" maxLength={40} value={v.ctaLabel} onChange={(e) => set({ ctaLabel: e.target.value })} /><Input label="Button link" type="url" value={v.ctaUrl} onChange={(e) => set({ ctaUrl: e.target.value })} placeholder="https://" /><Input label="Send on" type="datetime-local" value={v.scheduledFor} onChange={(e) => set({ scheduledFor: e.target.value })} hint="On the clock of each branch. Empty sends after approval." /></div>
        <div className="flex justify-end gap-2 border-t border-zinc-100 pt-3"><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" variant="secondary" isLoading={busy} disabled={!reach.length || !v.channels.length}>Prepare {reach.length} {reach.length === 1 ? "draft" : "drafts"}</Button></div>
      </form>
    </Modal>
  );
}

function Links({ branches }: { branches: Data["branches"] }) {
  const { toast } = useToast();
  const [qr, setQr] = useState<{ name: string; url: string; image: string } | null>(null);
  const copy = (path: string) => void navigator.clipboard.writeText(`${window.location.origin}${path}`).then(() => toast({ variant: "success", title: "Link copied" }), () => toast({ variant: "error", title: "Could not copy the link" }));
  const show = async (name: string, path: string) => { const url = `${window.location.origin}${path}`; setQr({ name, url, image: await QRCode.toDataURL(url, { width: 640, margin: 2 }) }); };
  return (
    <Panel title="Links of each branch" note="Use the link of the right branch in posts and posters.">
      <ul className="divide-y divide-zinc-100">{branches.map((b) => <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"><span className="min-w-0"><b className="text-zinc-900">{b.name}</b><span className="block truncate text-zinc-500">{b.link}</span></span><span className="flex flex-wrap gap-1.5"><Button size="sm" variant="outline" leftIcon={<Copy className="h-3.5 w-3.5" />} onClick={() => copy(b.link)}>Order link</Button><Button size="sm" variant="outline" leftIcon={<Copy className="h-3.5 w-3.5" />} onClick={() => copy(b.menu)}>Menu link</Button><Button size="sm" variant="outline" aria-label={`QR code of ${b.name}`} onClick={() => void show(b.name, b.link)}><QrCode className="h-3.5 w-3.5" /></Button></span></li>)}</ul>
      {/* eslint-disable-next-line @next/next/no-img-element -- drawn in the browser, nothing to optimise */}
      {qr && <Modal open onClose={() => setQr(null)} title={qr.name}><div className="space-y-3 text-center"><img src={qr.image} alt={`QR code for ordering at ${qr.name}`} className="mx-auto w-64 max-w-full" /><p className="break-all text-xs text-zinc-500">{qr.url}</p><a href={qr.image} download={`${qr.name.replace(/[^A-Za-z0-9]+/g, "-")}-order-qr.png`} className="inline-flex h-9 items-center rounded-xl border border-zinc-200 px-4 text-xs font-semibold hover:bg-zinc-50">Save picture</a></div></Modal>}
    </Panel>
  );
}

export function CampaignsScreen({ currency }: ScreenProps) {
  const { data, error, stale, refresh, run } = useOffice<Data>("campaigns");
  const [making, setMaking] = useState(false);
  const [form, setForm] = useState<FormSpec | null>(null);
  const money = (value: number) => formatCurrency(value, currency);
  const move = async (groupId: string, name: CampaignMove, branchId?: string) => { if (name !== "cancel" || window.confirm("Cancel this campaign? Messages that were sent stay sent.")) await run("move", { groupId, move: name, branchId }, "Campaign changed"); };
  const template = () => setForm({
    title: "Save a template for all branches", initial: { language: "en", kind: "CAMPAIGN" }, onSubmit: (v) => run("template", v, "Template saved"),
    fields: [{ name: "name", label: "Name", required: true }, { name: "kind", label: "Kind", type: "select", required: true, options: Object.entries(TEMPLATE_KINDS).map(([value, text]) => ({ value, label: text })) }, { name: "language", label: "Language", type: "select", required: true, options: Object.entries(LANGUAGES).map(([value, text]) => ({ value, label: text })) }, { name: "subject", label: "Subject", required: true, wide: true }, { name: "body", label: "Message", type: "textarea", required: true, wide: true }],
  });
  return (
    <PageShell title="Branch Campaigns" description="One message for several branches, each with its own name, address and prices" onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}
      actions={data?.ready && data.branches.length > 0 && <><Button size="sm" variant="outline" onClick={template}>New template</Button><Button size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setMaking(true)}>New campaign</Button></>}>
      {data && <>
        {!data.ready && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Campaigns need the loyalty database update first.</p>}
        {data.groups.length ? <ul className="space-y-3">{data.groups.map((g) => <li key={g.id} className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-sm font-bold text-zinc-900">{g.name}</h2><p className="text-xs text-zinc-500">{CAMPAIGN_TYPES[g.type as keyof typeof CAMPAIGN_TYPES] ?? g.type} · {g.channels.map((c) => MESSAGE_CHANNELS[c as MessageChannel]).join(", ")} · {g.scheduledAt ? `planned for ${at(g.scheduledAt)}` : `made ${at(g.createdAt)}`}</p></div><div className="flex flex-wrap gap-1.5">{g.moves.map((m) => <Button key={m} size="sm" variant={m === "submit" || m === "approve" ? "secondary" : "outline"} onClick={() => void move(g.id, m)}>{MOVES[m]}</Button>)}</div></div>
          <p className="mt-2 text-xs text-zinc-700">{g.total.sent} sent, {g.total.failed} failed{g.total.orders > 0 && `, ${g.total.orders} orders with the coupon worth ${money(g.total.sales)}, ${money(g.total.discount)} discount`}</p>
          <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-amber-800">By branch</summary><ul className="mt-2 divide-y divide-zinc-100">{g.rows.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"><span><b>{r.branch}</b> {r.sent} sent, {r.waiting} waiting, {r.skipped} not allowed{r.failed > 0 && `, ${r.failed} failed`}{r.note && <span className="block text-zinc-500">{r.note}</span>}</span><Status value={r.status} /></li>)}</ul></details>
        </li>)}</ul> : data.ready && <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-xs text-zinc-500">No campaign for several branches yet.</p>}
        <Links branches={data.branches} />
      </>}
      {making && data && <CampaignForm data={data} currency={currency} run={run} onClose={() => setMaking(false)} />}
      {form && <FormModal spec={form} onClose={() => setForm(null)} />}
    </PageShell>
  );
}
