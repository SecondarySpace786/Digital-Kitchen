"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Bars, Plot } from "@/features/analytics/charts/Plot";
import { Notices, TableView } from "@/features/analytics/SheetView";
import type { Answer, Draft, Origin, Tone } from "@/lib/ai/answer";
import { show, type Card } from "@/lib/analytics/sheet";
import { DraftCard } from "./DraftCard";

const TONES: Record<Tone, string> = { good: "bg-emerald-50 text-emerald-800", warning: "bg-amber-50 text-amber-800", bad: "bg-rose-50 text-rose-700", plain: "bg-zinc-100 text-zinc-700" };
/** A person must be able to tell a calculated answer from one that an AI wrote. */
const ORIGINS: Record<Origin, string> = { records: "Calculated from your records", gemini: "Written with Google Gemini", sample: "Sample text, no AI was used", app: "Built-in reply" };

function Figure({ card, currency }: { card: Card; currency: string }) {
  const change = card.growth?.change;
  const good = change ? change > 0 !== !!card.lowerIsBetter : null;
  return (
    <div className="min-w-0 rounded-xl border border-zinc-200 bg-white p-2.5 text-xs" title={card.help}>
      <p className="text-[10px] font-medium text-zinc-500">{card.label}</p>
      <p className="mt-0.5 break-words text-sm font-bold text-zinc-900 tabular-nums"><bdi>{card.text ?? show(card.value, card.unit, currency)}</bdi></p>
      {typeof change === "number" && <p className={`text-[10px] font-semibold ${good === null ? "text-zinc-500" : good ? "text-emerald-700" : "text-rose-700"}`}><bdi>{change > 0 ? "▲" : change < 0 ? "▼" : "="} {Math.abs(change).toFixed(1).replace(/\.0$/, "")}%</bdi></p>}
      {card.caution && <p className="text-[10px] font-semibold text-amber-700">{card.caution}</p>}
    </div>
  );
}

const clock = (at: string, timeZone: string) => new Date(at).toLocaleTimeString("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" });

/** What the figures cover and where they can be checked. */
function Basis({ answer }: { answer: Answer }) {
  const { basis } = answer;
  const days = basis?.from && (basis.from === basis.to ? basis.from : `${basis.from} to ${basis.to}`);
  const parts = basis ? [basis.period, days, basis.running && "not over yet", ...(basis.filters ?? []), basis.currency, `read at ${clock(basis.updatedAt, basis.timezone)} (${basis.timezone})`].filter((part) => !!part) : [];
  return <p dir="ltr" className="text-[10px] leading-4 text-zinc-500">{[ORIGINS[answer.origin], ...parts].map((part, i) => <span key={i}>{i > 0 && " · "}<bdi>{part}</bdi></span>)}</p>;
}

/** The figures, charts, lists and forms below the text of an answer. */
export function AnswerView({ answer, onNavigate, onDraft }: { answer: Answer; onNavigate: () => void; onDraft: (draft: Draft) => void }) {
  const currency = answer.basis?.currency ?? "";
  return (
    <div dir={answer.language === "ur" ? "rtl" : "ltr"} className="w-full min-w-0 space-y-2">
      {!!answer.cards?.length && <div className="grid grid-cols-2 gap-2">{answer.cards.map((card) => <Figure key={card.key} card={card} currency={currency} />)}</div>}
      {answer.charts?.map((chart) => (
        <figure key={chart.id} dir="ltr" className="min-w-0 rounded-xl border border-zinc-200 bg-white p-3">
          <figcaption className="mb-2 text-xs font-bold text-zinc-900">{chart.title}</figcaption>
          {chart.type === "bars" ? <Bars rows={chart.rows.map((row) => ({ at: row.at, label: row.label ?? row.at, value: Number(row[chart.series[0].key] ?? 0) }))} unit={chart.unit} currency={currency} /> : <Plot rows={chart.rows} series={chart.series} unit={chart.unit} currency={currency} label={chart.title} type={chart.type} empty={chart.empty} />}
        </figure>
      ))}
      {answer.table && <div className="min-w-0 rounded-xl border border-zinc-200 bg-white p-3"><p className="mb-2 text-xs font-bold text-zinc-900">{answer.table.title}</p><TableView table={answer.table} currency={currency} /></div>}
      {!!answer.items?.length && (
        <ul className="max-h-72 divide-y divide-zinc-100 overflow-y-auto rounded-xl border border-zinc-200 bg-white">
          {answer.items.map((item) => {
            const body = <><span className="min-w-0 flex-1"><span className="block break-words font-semibold text-zinc-900">{item.title}</span>{item.subtitle && <span className="block break-words text-[10px] text-zinc-500">{item.subtitle}</span>}</span>{item.badge && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${TONES[item.tone ?? "plain"]}`}>{item.badge}</span>}</>;
            const look = "flex items-center justify-between gap-2 px-3 py-2 text-xs";
            return <li key={item.id}>{item.href ? <Link href={item.href} onClick={onNavigate} className={`${look} hover:bg-zinc-50`}>{body}</Link> : <span className={look}>{body}</span>}</li>;
          })}
        </ul>
      )}
      {answer.qr?.map((code) => (
        <div key={code.link} dir="ltr" className="flex w-full items-center gap-3 rounded-xl border border-zinc-200 bg-white p-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture made on the server for this answer, not a file to optimise */}
          {code.image && <img src={code.image} alt={`QR code for ${code.label}`} className="h-20 w-20 shrink-0 rounded-lg border border-zinc-200 bg-white p-1" />}
          <div className="min-w-0 flex-1 space-y-1.5 text-[11px]">
            <p className="font-bold text-zinc-900">{code.label}</p>
            <p className="break-all font-mono text-[10px] text-zinc-500">{code.link}</p>
            <div className="flex flex-wrap gap-1.5">
              <a href={code.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-lg bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-white hover:bg-zinc-800">Open Link</a>
              <button type="button" onClick={() => void navigator.clipboard?.writeText(code.link)} className="inline-flex cursor-pointer items-center rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-[10px] font-semibold text-zinc-700 hover:bg-zinc-100">Copy Link</button>
            </div>
          </div>
        </div>
      ))}
      {answer.draft && <div dir="ltr"><DraftCard key={answer.draft.id + answer.draft.state} draft={answer.draft} onChange={onDraft} /></div>}
      {!!answer.notices?.length && <Notices items={answer.notices} />}
      <Basis answer={answer} />
      {answer.source && <Link href={answer.source.href} onClick={onNavigate} className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700">{answer.source.label}<ArrowRight className="h-3 w-3 rtl:rotate-180" /></Link>}
    </div>
  );
}

/** An answer as plain text, for the clipboard. */
export function plainAnswer(answer: Answer) {
  const currency = answer.basis?.currency ?? "";
  return [
    answer.text,
    ...(answer.cards ?? []).map((c) => `${c.label}: ${c.text ?? show(c.value, c.unit, currency)}${c.caution ? ` (${c.caution})` : ""}`),
    ...(answer.items ?? []).map((i) => [i.title, i.subtitle, i.badge].filter(Boolean).join(" · ")),
    ...(answer.table ? [answer.table.columns.map((c) => c.label).join("\t"), ...answer.table.rows.map((row) => answer.table!.columns.map((c) => show(row[c.key], c.unit, currency)).join("\t"))] : []),
    answer.basis?.from ? `${answer.basis.from} to ${answer.basis.to}, ${answer.basis.timezone}` : "",
  ].filter(Boolean).join("\n");
}
