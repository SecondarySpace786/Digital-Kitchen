"use client";

import React, { useEffect, useState } from "react";
import { MessageCircle, Navigation, Phone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CARD, Field, FIELD, when } from "@/features/complaints/parts";
import { call } from "@/features/complaints/request";
import { directionsHref, phoneHref, Pill } from "@/features/delivery/hub/parts";
import { NumberField } from "@/features/loyalty/BenefitFields";
import { LINK, useAction } from "@/features/loyalty/shared";
import { FAILURE_REASONS } from "@/lib/delivery/stages";
import { cn, formatCurrency } from "@/lib/utils";
import type { RiderHome, RiderJob } from "@/services/delivery/rider-work.service";
import { Chat } from "./Chat";
import { Proof } from "./Proof";

type Act = (body: Record<string, unknown>, done: string) => Promise<boolean>;

function Countdown({ until }: { until: string }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((Date.parse(until) - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return left === null ? null : <span role="timer" className={cn("font-bold tabular-nums", left < 20 ? "text-rose-700" : "text-amber-800")}>{left ? `Answer within ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Time is up"}</span>;
}

function HandOver({ job, home, busy, act, refresh, onClose }: { job: RiderJob; home: RiderHome; busy: boolean; act: Act; refresh: () => unknown; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [recipient, setRecipient] = useState("");
  const [cash, setCash] = useState<number | null>(job.collectCash ? job.due : null);
  const [unpaid, setUnpaid] = useState(false);
  const [why, setWhy] = useState("");
  const { proof } = home.rules;
  const money = (v: number) => formatCurrency(v, home.currency);
  const change = Math.round(((cash ?? 0) - job.due) * 100) / 100;
  const taken = proof === "NONE" || job.proofs.some((p) => p.kind === proof);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const done = await act({ action: "deliver", ...(code ? { code } : {}), ...(recipient ? { recipient } : {}), ...(job.collectCash ? (unpaid ? { unpaidReason: why } : { cashReceived: cash ?? 0 }) : {}) }, "Delivered. Well done!");
    if (done) onClose();
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
      {home.rules.code && <Field label="Delivery code" required hint="Ask the customer for the 6 digits on their tracking page.">{(p) => <input {...p} required inputMode="numeric" autoComplete="off" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={cn(FIELD, "h-12 text-center text-lg font-bold tracking-[0.4em]")} />}</Field>}
      {proof !== "NONE" && <Proof kind={proof} jobId={job.id} taken={taken} onSaved={refresh} />}
      {job.collectCash && !unpaid && <><NumberField label="Cash received" required step="any" min={job.due} value={cash} onChange={setCash} hint={`${money(job.due)} is owed.`} />{change > 0 && <p className="text-sm font-bold text-zinc-900">Give back {money(change)}</p>}</>}
      {job.collectCash && <label className="flex min-h-10 items-center gap-2 text-xs font-semibold text-zinc-800"><input type="checkbox" checked={unpaid} onChange={(e) => setUnpaid(e.target.checked)} className="h-4 w-4 accent-zinc-900" />The customer did not pay</label>}
      {unpaid && <Field label="Why?" required hint="Your manager is told.">{(p) => <input {...p} required minLength={3} maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} className={FIELD} />}</Field>}
      <Field label="Received by" hint="Optional">{(p) => <input {...p} maxLength={120} value={recipient} onChange={(e) => setRecipient(e.target.value)} className={FIELD} />}</Field>
      <div className="flex gap-2"><Button type="submit" size="lg" className="flex-1" isLoading={busy} disabled={!taken}>Finish delivery</Button><Button type="button" size="lg" variant="outline" onClick={onClose}>Back</Button></div>
    </form>
  );
}

function Trouble({ travelling, busy, act, onClose }: { travelling: boolean; busy: boolean; act: Act; onClose: () => void }) {
  const [kind, setKind] = useState(travelling ? "fail" : "HELP");
  const [why, setWhy] = useState("CUSTOMER_UNAVAILABLE");
  const [note, setNote] = useState("");
  return (
    <form className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/50 p-3" onSubmit={(e) => { e.preventDefault(); void act(kind === "fail" ? { action: "fail", why, note } : { action: "ask", kind, note }, kind === "fail" ? "Your manager decides what happens next" : "Your manager was told").then((ok) => ok && onClose()); }}>
      <Field label="What do you need?">{(p) => <select {...p} value={kind} onChange={(e) => setKind(e.target.value)} className={FIELD}>{travelling && <option value="fail">I cannot deliver this order</option>}<option value="HELP">Help from a manager</option>{travelling && <option value="REDELIVERY">Deliver it at another time</option>}<option value="OTHER">Something else</option></select>}</Field>
      {kind === "fail" && <Field label="What happened?">{(p) => <select {...p} value={why} onChange={(e) => setWhy(e.target.value)} className={FIELD}>{Object.entries(FAILURE_REASONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field>}
      <Field label="Note" required={kind !== "fail"}>{(p) => <textarea {...p} rows={2} required={kind !== "fail"} minLength={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={FIELD} />}</Field>
      <div className="flex gap-2"><Button type="submit" variant="danger" isLoading={busy}>Send</Button><Button type="button" variant="outline" onClick={onClose}>Back</Button></div>
    </form>
  );
}

export function JobCard({ job, home, position, refresh, children }: { job: RiderJob; home: RiderHome; position?: number; refresh: () => unknown; children?: React.ReactNode }) {
  const { busy, run } = useAction();
  const [panel, setPanel] = useState<"deliver" | "trouble" | "reject" | "chat" | "collect" | null>(null);
  const [why, setWhy] = useState("");
  const [cash, setCash] = useState<number | null>(job.due);
  const act: Act = (body, done) => run(async () => { await call(`/api/rider/deliveries/${job.id}`, "POST", body); await refresh(); }, done);
  const money = (v: number) => formatCurrency(v, home.currency);
  const offered = job.riderStep === "OFFERED";
  const travelling = ["PICKED_UP", "ON_THE_WAY", "ARRIVING"].includes(job.leg);
  const next: [string, string, string] | null = job.leg === "WAITING"
    ? job.riderStep === "ACCEPTED" ? ["atRestaurant", "I am at the restaurant", "The kitchen knows you are here"] : job.riderStep === "AT_RESTAURANT" ? ["pickup", "I have the food", "Picked up"] : null
    : job.leg === "PICKED_UP" ? ["depart", "Start driving", "On the way"] : job.leg === "ON_THE_WAY" ? ["arriving", "Almost there", "The customer knows you are close"] : job.leg === "FAILED" ? ["return", "Bring it back", "Returning"] : job.leg === "RETURNING" ? ["returned", "Food is back at the restaurant", "Returned"] : null;
  const waiting = next?.[0] === "pickup" && !job.foodReady;
  return (
    <article className={cn(CARD, "space-y-3 text-xs", offered && "border-amber-400 bg-amber-50/40")} aria-label={`Order ${job.orderNumber}`}>
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="text-sm font-bold break-words text-zinc-900">{position && <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-zinc-900 text-[11px] text-white">{position}</span>}{offered ? "New order for you" : job.customerName}</h3><p className="font-mono text-[11px] text-zinc-500">{job.orderNumber}</p></div>{offered && job.respondBy ? <Countdown until={job.respondBy} /> : <Pill name={job.stage}>{job.stageLabel}</Pill>}</div>
      <div className="space-y-0.5 text-zinc-700"><p className="text-sm break-words">{job.address}</p>{job.landmark && <p>Near {job.landmark}</p>}{job.instructions && <p className="font-semibold text-amber-900">{job.instructions}</p>}<p className="text-zinc-500">{[job.awayKm !== null ? `${job.awayKm} km away` : job.km !== null && `${job.km} km from the restaurant`, job.promisedTo && `due ${when(job.promisedTo).split(", ").at(-1)}`, job.scheduledFor && "ordered for later"].filter(Boolean).join(" · ")}</p></div>
      {job.care.length > 0 && !offered && <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-orange-900"><b>Take extra care</b><ul className="mt-1 list-inside list-disc">{job.care.map((c) => <li key={c}>{c}</li>)}</ul></div>}
      <p className={cn("rounded-xl px-3 py-2 text-sm font-bold", job.collectCash ? "bg-amber-100 text-amber-950" : "bg-emerald-50 text-emerald-900")}>{job.collectCash ? `Collect ${money(job.due)} in cash` : job.due > 0 ? `${money(job.due)} is not paid yet` : "Already paid"}</p>
      <details><summary className="min-h-8 cursor-pointer font-semibold text-zinc-800">{job.items.reduce((n, i) => n + i.quantity, 0)} items</summary><ul className="mt-1 space-y-1">{job.items.map((i) => <li key={i.id} className="break-words"><b>{i.quantity} ×</b> {i.name}{i.options && <span className="text-zinc-500"> · {i.options}</span>}{i.notes && <span className="block text-amber-800">{i.notes}</span>}</li>)}</ul></details>
      {offered ? (panel === "reject"
        ? <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void act({ action: "reject", reason: why }, "Another rider will be asked"); }}><Field label="Why not?" required>{(p) => <input {...p} required minLength={3} maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} className={FIELD} />}</Field><div className="flex gap-2"><Button type="submit" variant="danger" isLoading={busy}>Decline</Button><Button type="button" variant="outline" onClick={() => setPanel(null)}>Back</Button></div></form>
        : <div className="flex gap-2"><Button size="lg" className="flex-1" isLoading={busy} onClick={() => void act({ action: "accept" }, "The order is yours")}>Accept</Button><Button size="lg" variant="outline" onClick={() => setPanel("reject")}>Decline</Button></div>) : (
        <>
          <div className="flex flex-wrap gap-1.5">{job.customerPhone && <a className={LINK} href={phoneHref(job.customerPhone)}><Phone className="h-3.5 w-3.5" />Call</a>}<a className={LINK} href={directionsHref(job.point, job.address)} target="_blank" rel="noopener noreferrer"><Navigation className="h-3.5 w-3.5" />Directions</a>{job.leg !== "DELIVERED" && <button type="button" aria-expanded={panel === "chat"} onClick={() => setPanel(panel === "chat" ? null : "chat")} className={cn(LINK, "cursor-pointer")}><MessageCircle className="h-3.5 w-3.5" />Chat{job.messages > 0 && ` (${job.messages})`}</button>}</div>
          {panel === "chat" && <Chat url={`/api/rider/deliveries/${job.id}/chat`} me="RIDER" />}
          {panel === "deliver" ? <HandOver job={job} home={home} busy={busy} act={act} refresh={refresh} onClose={() => setPanel(null)} /> : panel === "trouble" ? <Trouble travelling={travelling} busy={busy} act={act} onClose={() => setPanel(null)} />
            : job.leg === "DELIVERED" ? <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void act({ action: "collect", cashReceived: cash ?? 0 }, "Cash recorded"); }}><NumberField label="Cash received later" required step="any" min={job.due} value={cash} onChange={setCash} /><Button type="submit" isLoading={busy}>Record cash</Button></form>
            : <div className="space-y-2">
              {waiting && <p className="font-semibold text-amber-900">The kitchen is still preparing this order.</p>}
              <div className="flex flex-wrap gap-2">{next && <Button size="lg" className="flex-1" variant={job.leg === "ON_THE_WAY" ? "outline" : "primary"} disabled={waiting} isLoading={busy} onClick={() => void act({ action: next[0] }, next[2])}>{next[1]}</Button>}{["ON_THE_WAY", "ARRIVING"].includes(job.leg) && <Button size="lg" className="flex-1" onClick={() => setPanel("deliver")}>Deliver</Button>}<Button size="lg" variant="ghost" onClick={() => setPanel("trouble")}>Problem</Button></div>
            </div>}
        </>
      )}
      {children}
    </article>
  );
}
