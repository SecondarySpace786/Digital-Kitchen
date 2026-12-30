"use client";

import React, { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Blank, CARD, Field, FIELD, Loading, onDay } from "@/features/complaints/parts";
import { useAction } from "@/features/loyalty/shared";
import type { SegmentRules } from "@/lib/loyalty/segments";
import { TEMPLATE_KINDS, type TemplateKind } from "@/lib/loyalty/templates";
import { cn, formatCurrency } from "@/lib/utils";
import { RulesFields } from "./RulesFields";
import { LANGUAGES, MessagePreview, send, WordingFields, type CatalogData, type Preview, type Rights, type Segments, type Templates } from "./shared";
import type { Wire } from "@/features/complaints/request";
import type { previewSegment } from "@/services/campaigns/library.service";

type Sample = Wire<Awaited<ReturnType<typeof previewSegment>>>;

function Members({ rules, currency }: { rules: SegmentRules; currency: string }) {
  const [found, setFound] = useState<Sample | null>(null);
  const key = JSON.stringify(rules);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => void send<Sample>("/audience", { action: "preview-rules", rules: JSON.parse(key) }).then((r) => current && setFound(r), () => current && setFound(null)), 300);
    return () => { current = false; clearTimeout(timer); };
  }, [key]);
  if (!found) return <Loading />;
  return <div className="rounded-xl border border-zinc-200 p-3 text-xs" aria-live="polite"><p className="font-bold text-zinc-900">{found.customers.toLocaleString()} customers{found.customers > found.sample.length && `, first ${found.sample.length} shown`}</p><ul className="mt-1 max-h-48 divide-y divide-zinc-100 overflow-y-auto">{found.sample.map((c) => <li key={c.id} className="flex justify-between gap-3 py-1.5"><span className="break-words">{c.name}</span><span className="shrink-0 text-zinc-500">{c.orders} orders · {formatCurrency(c.spend, currency)}{c.lastOrderAt && ` · ${onDay(c.lastOrderAt)}`}</span></li>)}</ul></div>;
}

interface SegmentForm { id: string | null; name: string; description: string; rules: SegmentRules }

export function SegmentsTab({ segments, catalog, rights, refresh }: { segments: Segments; catalog: CatalogData; rights: Rights; refresh: () => Promise<unknown> }) {
  const [editing, setEditing] = useState<SegmentForm | null>(null);
  const { busy, run } = useAction();
  const { currency } = catalog.restaurant;
  const card = (key: string, name: string, help: string | null, size: { customers: number; spend: number }, form: SegmentForm, saved: boolean) => (
    <li key={key} className={cn(CARD, "flex min-w-0 flex-col justify-between gap-3 !p-4 text-xs")}>
      <div><h3 className="text-sm font-bold break-words text-zinc-900">{name}</h3>{help && <p className="mt-0.5 text-zinc-500">{help}</p>}</div>
      <div className="flex items-end justify-between gap-2"><p><b className="text-xl text-zinc-900 tabular-nums">{size.customers.toLocaleString()}</b><span className="block text-[11px] text-zinc-500">{formatCurrency(size.spend, currency)} spent</span></p>
        {rights.manage && <span className="flex gap-1"><Button size="sm" variant="outline" className="h-9" onClick={() => setEditing(form)}>{saved ? "Edit" : "See and adapt"}</Button>{saved && <Button size="sm" variant="ghost" className="h-9 text-rose-700" disabled={busy} onClick={() => window.confirm(`Delete "${name}"?`) && void run(() => send("/audience", { action: "delete", id: form.id }), "Deleted").then(refresh)}>Delete</Button>}</span>}</div>
    </li>
  );
  const GRID = "motion-stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3";
  return (
    <div className="space-y-6">
      <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="max-w-xl text-xs text-zinc-500">Counted from finished orders among {segments.total.toLocaleString()} customers. Complaints, staff notes and allergies are never used.</p>{rights.manage && <Button size="sm" className="h-9" onClick={() => setEditing({ id: null, name: "", description: "", rules: { match: "ALL" } })} leftIcon={<Plus className="h-3.5 w-3.5" />}>New segment</Button>}</div>
        {segments.saved.length > 0 && <ul className={GRID}>{segments.saved.map((s) => card(s.id, s.name, s.description, s, { id: s.id, name: s.name, description: s.description ?? "", rules: s.rules as SegmentRules }, true))}</ul>}</section>
      <section className="space-y-3"><h2 className="text-sm font-bold text-zinc-900">Ready-made segments</h2><ul className={GRID}>{segments.presets.map((s) => card(s.preset, s.name, s.help, s, { id: null, name: "", description: "", rules: { match: "ALL", preset: s.preset } }, false))}</ul></section>
      {editing && <Modal open size="lg" onClose={() => setEditing(null)} title={editing.id ? "Edit segment" : "New segment"} footer={<><Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" form="segment" isLoading={busy}>Save</Button></>}>
        <form id="segment" className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(() => send("/audience", { action: "save", data: editing }), "Segment saved").then((ok) => { if (ok) { setEditing(null); void refresh(); } }); }}>
          <Field label="Name" required>{(p) => <input {...p} required minLength={2} maxLength={80} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={FIELD} />}</Field>
          <Field label="Description">{(p) => <input {...p} maxLength={300} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className={FIELD} />}</Field>
          <RulesFields rules={editing.rules} levels={catalog.levels} onChange={(rules) => setEditing({ ...editing, rules })} /><Members rules={editing.rules} currency={currency} />
        </form></Modal>}
    </div>
  );
}

interface TemplateForm { id: string | null; name: string; kind: TemplateKind; language: "en" | "roman" | "ur"; subject: string; body: string }

export function TemplatesTab({ templates, rights, refresh }: { templates: Templates; rights: Rights; refresh: () => Promise<unknown> }) {
  const [language, setLanguage] = useState<TemplateForm["language"]>("en");
  const [editing, setEditing] = useState<TemplateForm | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const { busy, run } = useAction();
  const look = (t: { subject: string; body: string }) => void run(async () => setPreview(await send<Preview>("/templates", { action: "preview", data: { subject: t.subject, body: t.body } })));
  const card = (key: string, title: string, t: Omit<TemplateForm, "name">, name: string) => (
    <li key={key} className={cn(CARD, "flex min-w-0 flex-col gap-2 !p-4 text-xs")}><p className="font-semibold text-amber-800">{title}</p><p dir="auto" className="font-bold break-words text-zinc-900">{t.subject}</p><p dir="auto" className="line-clamp-4 flex-1 break-words whitespace-pre-line text-zinc-600">{t.body}</p>
      {rights.manage && <div className="flex flex-wrap gap-1.5 border-t border-zinc-100 pt-2"><Button size="sm" variant="outline" className="h-9" disabled={busy} onClick={() => look(t)}>Preview</Button><Button size="sm" variant="outline" className="h-9" onClick={() => setEditing({ ...t, name })}>{t.id ? "Edit" : "Use and change"}</Button>{t.id && <Button size="sm" variant="ghost" className="h-9 text-rose-700" disabled={busy} onClick={() => window.confirm(`Delete "${name}"?`) && void run(() => send("/templates", { action: "delete", id: t.id }), "Deleted").then(refresh)}>Delete</Button>}</div>}</li>
  );
  const GRID = "motion-stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3";
  return (
    <div className="space-y-6">
      <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="max-w-xl text-xs text-zinc-500">Your restaurant&apos;s name, a plain-text copy and an unsubscribe link are added to every promotional email.</p>{rights.manage && <Button size="sm" className="h-9" onClick={() => setEditing({ id: null, name: "", kind: "CAMPAIGN", language, subject: "", body: "" })} leftIcon={<Plus className="h-3.5 w-3.5" />}>New template</Button>}</div>
        {templates.saved.length ? <ul className={GRID}>{templates.saved.map((t) => card(t.id, `${t.name} · ${TEMPLATE_KINDS[t.kind as TemplateKind]}`, { id: t.id, kind: t.kind as TemplateKind, language: t.language as "en", subject: t.subject, body: t.body }, t.name))}</ul> : <Blank>No templates of your own yet.</Blank>}</section>
      <section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-bold text-zinc-900">Ready-made texts</h2><select aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value as "en")} className={cn(FIELD, "w-auto")}>{LANGUAGES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div>
        <ul className={GRID}>{templates.starters.filter((t) => t.language === language).map((t) => card(t.kind, TEMPLATE_KINDS[t.kind], { ...t, id: null }, ""))}</ul></section>
      {editing && <Modal open size="lg" onClose={() => setEditing(null)} title={editing.id ? "Edit template" : "New template"} footer={<><Button variant="outline" disabled={busy || !editing.subject || !editing.body} onClick={() => look(editing)}>Preview</Button><Button type="submit" form="template" isLoading={busy}>Save</Button></>}>
        <form id="template" className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(() => send("/templates", { action: "save", data: editing }), "Template saved").then((ok) => { if (ok) { setEditing(null); void refresh(); } }); }}>
          <div className="grid gap-3 sm:grid-cols-3"><Field label="Name" required>{(p) => <input {...p} required minLength={2} maxLength={80} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={FIELD} />}</Field>
            <Field label="Used for">{(p) => <select {...p} value={editing.kind} onChange={(e) => setEditing({ ...editing, kind: e.target.value as TemplateKind })} className={FIELD}>{Object.entries(TEMPLATE_KINDS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}</Field>
            <Field label="Language">{(p) => <select {...p} value={editing.language} onChange={(e) => setEditing({ ...editing, language: e.target.value as "en" })} className={FIELD}>{LANGUAGES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field></div>
          <WordingFields subject={editing.subject} body={editing.body} onChange={(change) => setEditing({ ...editing, ...change })} />
        </form></Modal>}
      {preview && <Modal open size="lg" onClose={() => setPreview(null)} title="Preview"><MessagePreview preview={preview} channels={["EMAIL", "IN_APP"]} /></Modal>}
    </div>
  );
}
