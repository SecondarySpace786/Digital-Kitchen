"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ExternalLink, FileText, MapPin, MessageCircle, Navigation, Phone } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Field, FIELD, Loading, Problem, Section, when } from "@/features/complaints/parts";
import { call, useFetched } from "@/features/complaints/request";
import { Check, flip, LINK, useAction } from "@/features/loyalty/shared";
import { MoveOrder } from "@/features/organization/MoveOrder";
import type { Ranking } from "@/lib/delivery/assignment";
import { FAILURE_REASONS } from "@/lib/delivery/stages";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import type { DeliveryDetails } from "@/services/delivery/board.service";
import { directionsHref, Facts, phoneHref, Pill, whatsappHref } from "./parts";

type Send = (body: Record<string, unknown>, done: string) => Promise<boolean>;
interface Step { label: string; done: string; ask?: "reason" | "assign" | "deliver" | "collect" | "fail" | "redeliver" | "close" | "delay" | "reschedule" | "payment"; danger?: boolean; hint?: string }

const STEPS: Record<string, Step> = {
  approve: { label: "Approve", done: "Order approved" }, reject: { label: "Reject", done: "Order rejected", ask: "reason", danger: true }, preparing: { label: "Start preparing", done: "The kitchen has started" }, ready: { label: "Mark ready", done: "Marked as ready" },
  assign: { label: "Assign rider", done: "Rider assigned", ask: "assign" }, unassign: { label: "Take rider off", done: "Rider removed", ask: "reason" }, accept: { label: "Accept for the rider", done: "Accepted" },
  pickup: { label: "Picked up", done: "Marked as picked up" }, depart: { label: "On the way", done: "Marked as on the way" }, arriving: { label: "Arriving", done: "Marked as arriving" },
  deliver: { label: "Mark delivered", done: "Delivered", ask: "deliver", hint: "Use this when the rider cannot confirm it. Your reason stays in the history." }, collect: { label: "Record cash", done: "Cash recorded", ask: "collect" },
  fail: { label: "Could not deliver", done: "Marked as failed", ask: "fail", danger: true }, return: { label: "Coming back", done: "Marked as returning" }, returned: { label: "Food is back", done: "Marked as returned" },
  redeliver: { label: "Deliver again", done: "A new attempt has started", ask: "redeliver" }, close: { label: "Close", done: "Closed", ask: "close", hint: "The order is cancelled. A payment is refunded separately." }, delay: { label: "Tell about a delay", done: "The customer sees the new time", ask: "delay" },
  reschedule: { label: "Change time", done: "Moved to another time", ask: "reschedule" }, payment: { label: "Payment method", done: "Payment method changed", ask: "payment" }, note: { label: "Add note", done: "Note saved", ask: "reason" },
  cancel: { label: "Cancel order", done: "Order cancelled", ask: "reason", danger: true }, refund: { label: "Refund", done: "Refund recorded", ask: "reason", danger: true, hint: "Records the refund of every payment on this order. It does not send money by itself." }, wastage: { label: "Count as waste", done: "Counted as waste" },
};
const FIRST = ["approve", "preparing", "ready", "assign", "pickup", "depart", "arriving", "deliver", "collect", "redeliver"];

function ChooseRider({ d, busy, onPick }: { d: DeliveryDetails; busy: boolean; onPick: (body: Record<string, unknown>) => void }) {
  const { data, error, refresh } = useFetched<Ranking>(`/api/delivery/orders/${d.id}/riders`, TOPICS.riders);
  const [why, setWhy] = useState("");
  const changing = !!d.rider && d.riderStep !== "NONE";
  if (!data) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const pick = (id: string, force = false) => onPick({ riderId: id, seenRiderId: d.rider?.id ?? null, mode: data.best?.id === id ? "SUGGESTED" : "MANUAL", force, ...(why ? { why } : {}) });
  return (
    <div className="space-y-3">
      <p className="text-zinc-600">{data.message}</p>
      {changing && <Field label={`Why change from ${d.rider!.name}?`}>{(p) => <input {...p} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} className={FIELD} />}</Field>}
      <ul className="space-y-2">
        {data.ranked.filter((r) => r.id !== d.rider?.id || !changing).map((r, i) => <li key={r.id} className={cn("flex items-center justify-between gap-3 rounded-xl border p-3", i === 0 ? "border-amber-300 bg-amber-50" : "border-zinc-200")}><span className="min-w-0"><b className="break-words text-zinc-900">{r.name}</b>{i === 0 && <span className="ml-1.5 text-[10px] font-bold text-amber-800">Best choice</span>}<span className="block text-[11px] text-zinc-600">{r.why}</span></span><Button size="sm" className="h-9 shrink-0" disabled={busy} onClick={() => pick(r.id)}>Assign</Button></li>)}
        {data.excluded.filter((r) => r.id !== d.rider?.id).map((r) => <li key={r.id} className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 p-3"><span className="min-w-0 text-zinc-500"><b className="break-words">{r.name}</b><span className="block text-[11px]">{r.why}</span></span><Button size="sm" variant="outline" className="h-9 shrink-0" disabled={busy} onClick={() => pick(r.id, true)}>Assign anyway</Button></li>)}
      </ul>
      {!data.ranked.length && !data.excluded.length && <p className="text-zinc-500">There are no riders yet. Add one in the Riders tab.</p>}
    </div>
  );
}

function StepForm({ name, step, d, busy, send, close }: { name: string; step: Step; d: DeliveryDetails; busy: boolean; send: Send; close: () => void }) {
  const [text, setText] = useState("");
  const [number, setNumber] = useState(name === "delay" ? "15" : d.bill.due ? String(d.bill.due) : "");
  const [choice, setChoice] = useState(name === "fail" ? "CUSTOMER_UNAVAILABLE" : name === "payment" ? d.payment : "");
  const [waste, setWaste] = useState(false);
  const [unpaid, setUnpaid] = useState(false);
  const cash = d.payment === "CASH" && d.bill.due > 0;
  const submit = async (extra: Record<string, unknown>) => { if (await send({ action: name, ...extra }, step.done)) close(); };
  if (step.ask === "assign") return <ChooseRider d={d} busy={busy} onPick={(body) => void submit(body)} />;
  const body = (): Record<string, unknown> => {
    switch (step.ask) {
      case "deliver": return { override: text, ...(cash ? (unpaid ? { unpaidReason: text } : { cashReceived: Number(number) }) : {}) };
      case "collect": return { cashReceived: Number(number) };
      case "fail": return { why: choice, note: text };
      case "close": return { reason: text, wastage: waste };
      case "delay": return { minutes: Number(number), reason: text };
      case "reschedule": return { scheduledFor: new Date(text).toISOString() };
      case "payment": return { method: choice };
      default: return name === "note" ? { note: text } : { reason: text };
    }
  };
  const needsText = !["collect", "payment", "fail", "reschedule"].includes(step.ask ?? "");
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(body()); }}>
      {step.hint && <p className="text-zinc-600">{step.hint}</p>}
      {step.ask === "fail" && <Field label="What happened?">{(p) => <select {...p} value={choice} onChange={(e) => setChoice(e.target.value)} className={FIELD}>{Object.entries(FAILURE_REASONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field>}
      {step.ask === "payment" && <Field label="The customer pays with">{(p) => <select {...p} value={choice} onChange={(e) => setChoice(e.target.value)} className={FIELD}>{[["CASH", "Cash"], ["CARD", "Card"], ["BANK_TRANSFER", "Bank transfer"], ["EASYPAISA", "Easypaisa"], ["JAZZCASH", "JazzCash"]].map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field>}
      {step.ask === "deliver" && cash && <Check label="Handed over without payment" hint="Managers are told, and the amount stays open." checked={unpaid} onChange={setUnpaid} />}
      {(step.ask === "collect" || (step.ask === "deliver" && cash && !unpaid)) && <Field label="Cash the customer gave" required hint={`${formatCurrency(d.bill.due, d.currency)} is owed.${Number(number) > d.bill.due ? ` Change: ${formatCurrency(Number(number) - d.bill.due, d.currency)}.` : ""}`}>{(p) => <input {...p} type="number" required min={d.bill.due} step="any" value={number} onChange={(e) => setNumber(e.target.value)} className={FIELD} />}</Field>}
      {step.ask === "delay" && <Field label="Extra minutes" required>{(p) => <input {...p} type="number" required min={5} max={240} value={number} onChange={(e) => setNumber(e.target.value)} className={FIELD} />}</Field>}
      {step.ask === "reschedule" && <Field label="New time" required hint="Choose a time that is offered to customers.">{(p) => <input {...p} type="datetime-local" required value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />}</Field>}
      {step.ask !== "collect" && step.ask !== "payment" && step.ask !== "reschedule" && <Field label={name === "note" ? "Note" : step.ask === "fail" ? "Note" : "Reason"} required={needsText}>{(p) => <textarea {...p} rows={2} required={needsText} minLength={needsText ? 3 : undefined} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />}</Field>}
      {step.ask === "close" && <Check label="The food is wasted" hint="It leaves the stock as wastage." checked={waste} onChange={setWaste} />}
      <div className="flex gap-2"><Button type="submit" variant={step.danger ? "danger" : "primary"} isLoading={busy}>{step.label}</Button><Button type="button" variant="outline" onClick={close}>Back</Button></div>
    </form>
  );
}

export function DeliveryPanel({ id, onClose, onMap, mayReport }: { id: string; onClose: () => void; onMap: (id: string) => void; mayReport: boolean }) {
  const { data: d, error, refresh } = useFetched<DeliveryDetails>(`/api/delivery/orders/${id}`, TOPICS.delivery);
  const { busy, run } = useAction();
  const [asking, setAsking] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const send: Send = (body, done) => run(async () => { await call(`/api/delivery/orders/${id}`, "POST", body); await refresh(); }, done);
  if (!d) return <BottomSheet title="Delivery" onClose={onClose}>{error ? <Problem text={error} retry={refresh} /> : <Loading />}</BottomSheet>;
  const money = (value: number) => formatCurrency(value, d.currency);
  const step = asking && d.actions.includes(asking) ? STEPS[asking] : null;
  const names = d.actions.filter((a) => STEPS[a]);
  const first = names.filter((a) => FIRST.includes(a)).slice(0, 3);
  const rest = names.filter((a) => !first.includes(a));
  const press = (name: string) => (STEPS[name].ask ? setAsking(name) : void send({ action: name }, STEPS[name].done));
  const label = (name: string) => (name === "assign" && d.rider ? "Change rider" : STEPS[name].label);
  const line = (text: string, value: number, note?: React.ReactNode) => <p className="flex justify-between gap-3"><span className="min-w-0 text-zinc-600">{text}{note && <span className="block text-[11px] text-zinc-500">{note}</span>}</span><span className="shrink-0 tabular-nums">{money(value)}</span></p>;

  return (
    <BottomSheet title={d.customerName} eyebrow={`Delivery ${d.orderNumber}`} onClose={onClose}
      footer={!step && names.length > 0 && <div className="flex flex-wrap gap-2">{first.map((a, i) => <Button key={a} size="md" variant={i === 0 ? "primary" : "outline"} disabled={busy} onClick={() => press(a)}>{label(a)}</Button>)}{rest.length > 0 && <Button size="md" variant="outline" aria-expanded={more} onClick={() => setMore(!more)}>More</Button>}
        {more && <div className="flex w-full flex-wrap gap-1.5 border-t border-zinc-100 pt-2">{rest.map((a) => <Button key={a} size="sm" className={cn("h-9", STEPS[a].danger && "text-rose-700")} variant="outline" disabled={busy} onClick={() => press(a)}>{label(a)}</Button>)}</div>}</div>}>
      {step && asking ? <div className="space-y-3 text-xs"><h3 className="text-sm font-bold text-zinc-900">{label(asking)}</h3><StepForm key={asking} name={asking} step={step} d={d} busy={busy} send={send} close={() => { setAsking(null); setMore(false); }} /></div> : (
        <div className="space-y-5 text-xs text-zinc-800">
          <div className="flex flex-wrap items-center gap-1.5"><Pill name={d.stage}>{d.stageLabel}</Pill><Pill name="KITCHEN">Kitchen: {d.kitchen}</Pill>{d.riderStep !== "NONE" && <Pill name={d.riderStep}>Rider: {d.riderStep.toLowerCase().replaceAll("_", " ")}</Pill>}<Pill name={d.paid ? "SETTLED" : "WAIT"}>{d.paid ? "Paid" : "Not paid"}</Pill></div>
          {d.delayNote && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-semibold text-amber-900">Delay: {d.delayNote}</p>}
          {d.care.alert && <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-orange-900"><b>Take extra care with this order</b><ul className="mt-1 list-inside list-disc">{d.care.steps.map((s) => <li key={s}>{s}</li>)}</ul></div>}
          <div className="flex flex-wrap gap-1.5">
            <a className={LINK} href={phoneHref(d.customerPhone)}><Phone className="h-3.5 w-3.5" />Call customer</a><a className={LINK} href={whatsappHref(d.customerPhone)} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</a>
            {d.rider && <a className={LINK} href={phoneHref(d.rider.phone)}><Phone className="h-3.5 w-3.5" />Call rider</a>}{!d.closed && <button type="button" className={cn(LINK, "cursor-pointer")} onClick={() => onMap(d.id)}><MapPin className="h-3.5 w-3.5" />Live map</button>}
            <a className={LINK} href={directionsHref(d.point, d.address)} target="_blank" rel="noopener noreferrer"><Navigation className="h-3.5 w-3.5" />Directions</a><a className={LINK} href={`/api/delivery/orders/${d.id}/slip`} target="_blank"><FileText className="h-3.5 w-3.5" />Print slip</a>
            <a className={LINK} href={`/delivery/track/${d.orderId}`} target="_blank"><ExternalLink className="h-3.5 w-3.5" />Customer page</a>{mayReport && <Link className={LINK} href={`/dashboard/customers/complaints?new=1&order=${d.orderId}`}>Report issue</Link>}
          </div>
          <Section title="Delivery"><Facts rows={[["Phone", d.customerPhone], ["Email", d.email], ["Address", d.address], ["Landmark", d.landmark], ["Instructions", d.instructions], ["Zone", d.zone], ["Distance", d.km === null ? null : `${d.km} km${d.kmEstimated ? " (estimated)" : ""}`], ["Placed", when(d.createdAt)], ["Scheduled for", d.scheduledFor && when(d.scheduledFor)], ["Kitchen starts", d.startsAt && when(d.startsAt)], ["Promised by", d.promisedTo && when(d.promisedTo)], ["Expected", d.etaFrom && d.etaTo && !d.closed && `${when(d.etaFrom)} to ${when(d.etaTo).split(", ").at(-1)}`], ["Preparing takes", d.prepMinutes && `${d.prepMinutes} min`], ["Travel takes", d.travelMinutes && `${d.travelMinutes} min`], ["Delivered", d.deliveredAt && when(d.deliveredAt)], ["Received by", d.recipient], ["Rider", d.rider?.name], ["Problem", d.failure && [d.failure, d.failureNote].filter(Boolean).join(": ")]]} />
            {d.needsCode && <p className="text-zinc-600">{d.code?.used ? "The delivery code was confirmed." : d.code ? `The customer has a delivery code.${d.code.tries ? ` Wrong tries: ${d.code.tries}.` : ""}${d.code.expired ? " It has expired." : ""}` : "The customer gets a delivery code when the food leaves."}</p>}
            {d.proofs.length > 0 && <div className="flex flex-wrap gap-2">{d.proofs.map((p) => <a key={p.id} className={LINK} href={`/api/delivery/proof/${p.id}`} target="_blank">{p.kind === "PHOTO" ? "Photo" : "Signature"} · {when(p.createdAt)}</a>)}</div>}</Section>
          <Section title="Items"><ul className="space-y-1.5">{d.lines.map((l) => <li key={l.id} className="flex justify-between gap-3"><span className="min-w-0 break-words"><b>{l.quantity} ×</b> {l.name}{l.options && <span className="block text-[11px] text-zinc-500">{l.options}</span>}{l.notes && <span className="block text-[11px] text-amber-800">{l.notes}</span>}</span><span className="shrink-0 tabular-nums">{money(l.unitPrice * l.quantity)}</span></li>)}</ul>
            <div className="space-y-1 border-t border-zinc-100 pt-2">{line("Food", d.bill.subtotal)}{d.bill.discount > 0 && line("Discounts", -d.bill.discount)}{d.bill.tax > 0 && line("Tax", d.bill.tax)}{line("Delivery fee", d.bill.fee, d.bill.adjusted ? `Set by ${d.bill.adjusted.by}: ${d.bill.adjusted.reason}` : d.bill.originalFee > d.bill.fee ? `Usually ${money(d.bill.originalFee)}` : null)}{d.bill.tip > 0 && line("Tip", d.bill.tip)}<p className="flex justify-between text-sm font-bold"><span>Total</span><span>{money(d.bill.total)}</span></p>{d.bill.paid > 0 && line("Paid", d.bill.paid)}{d.bill.due > 0 && <p className="flex justify-between font-bold text-amber-800"><span>{d.payment === "CASH" ? "Collect in cash" : "Still open"}</span><span>{money(d.bill.due)}</span></p>}</div></Section>
          {d.actions.includes("approve") && <MoveOrder deliveryId={d.id} currency={d.currency} onMoved={onClose} />}
          {!d.closed && <Section title="Before it leaves"><div>{d.checklist.items.map((item) => <Check key={item} label={item} checked={d.checklist.done.includes(item)} disabled={busy || !d.actions.includes("pack")} onChange={() => void send({ action: "pack", checks: flip(d.checklist.done, item) }, "Checklist saved")} />)}</div>{d.checklist.by && <p className="text-[11px] text-zinc-500">Checked by {d.checklist.by}</p>}</Section>}
          {d.complaints.length > 0 && <Section title="Complaints">{d.complaints.map((c) => <Link key={c.id} href={`/dashboard/customers/complaints?open=${c.id}`} className="block font-semibold underline">{c.reference} · {c.title}</Link>)}</Section>}
          {d.earnings.length > 0 && <Section title="Rider pay">{d.earnings.map((e, i) => <React.Fragment key={i}>{line(`${e.kind.toLowerCase()} (${e.status.toLowerCase()})`, e.amount)}</React.Fragment>)}</Section>}
          {d.offers.length > 0 && <Section title="Riders asked"><ul className="space-y-1.5">{d.offers.map((o) => <li key={o.id}><b>{o.rider}</b> · {o.status.toLowerCase()} · {when(o.at)}{(o.note || o.why) && <span className="block text-[11px] text-zinc-500">{o.note ?? o.why}</span>}</li>)}</ul></Section>}
          <Section title="History"><ol className="space-y-2 border-l-2 border-zinc-100 pl-3">{d.history.map((h) => <li key={h.id}><b className="text-zinc-900">{h.message}</b>{h.from && h.to && h.from !== h.to && <span className="text-zinc-500"> · {h.from} to {h.to}</span>}<span className="block text-[11px] text-zinc-500">{when(h.at)} · {h.by ?? "System"}{h.rider && ` · Rider ${h.rider}`}</span>{h.reason && <span className="block text-[11px] text-zinc-700">{h.reason}</span>}</li>)}</ol></Section>
        </div>
      )}
    </BottomSheet>
  );
}
