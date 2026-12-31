"use client";

import React, { useState } from "react";
import { FileText } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Blank, CARD, Field, FIELD, Loading, Pager, Problem, Section, when } from "@/features/complaints/parts";
import { call, useFetched } from "@/features/complaints/request";
import { NumberField } from "@/features/loyalty/BenefitFields";
import { Check, LINK, useAction } from "@/features/loyalty/shared";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency, wrappable } from "@/lib/utils";
import type { getSettlement, previewSettlement, SettlementList } from "@/services/delivery/settlement.service";
import { Pill, useKept } from "./parts";

type Go = (change: Record<string, string | null>) => void;
type Preview = Awaited<ReturnType<typeof previewSettlement>>;
type Full = Awaited<ReturnType<typeof getSettlement>>;
type Balance = SettlementList["balances"][number];

const ACCOUNTS = [["1010", "Cash drawer"], ["1000", "Main cash"], ["1100", "Bank"]] as const;
const ADJUST = [["BONUS", "Bonus", "Added to the rider's pay."], ["DEDUCTION", "Deduction", "Taken off the rider's pay."], ["CASH_LESS", "Cash: less owed", "For example fuel paid from the cash."], ["CASH_MORE", "Cash: more owed", "For example after a recount."], ["OPENING", "Starting balance", "Cash the rider already held before using this page."]] as const;
const STATUS: Record<string, string> = { PENDING: "Waiting for approval", PARTIAL: "Part paid", COMPLETED: "Completed", DISPUTED: "Disputed", CANCELLED: "Cancelled" };

const Account = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => <Field label="Money goes into">{(p) => <select {...p} value={value} onChange={(e) => onChange(e.target.value)} className={FIELD}>{ACCOUNTS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field>;
const Row = ({ label, value, bold }: { label: string; value: string; bold?: boolean }) => <p className={cn("flex justify-between gap-3", bold && "border-t border-zinc-200 pt-1 font-bold text-zinc-900")}><span className="min-w-0">{label}</span><span className="shrink-0 tabular-nums">{value}</span></p>;

function Settle({ rider, list, onClose, onSaved }: { rider: Balance; list: SettlementList; onClose: () => void; onSaved: () => void }) {
  const [net, setNet] = useState(false);
  const [pay, setPay] = useState(!list.paidByPayroll);
  const [received, setReceived] = useState<number | null>(null);
  const [account, setAccount] = useState("1010");
  const [note, setNote] = useState("");
  // One key for this form, so pressing twice records once.
  const [requestKey] = useState(() => crypto.randomUUID());
  const { busy, run } = useAction();
  const { data: p, error, refresh } = useFetched<Preview>(`/api/delivery/settlements?preview=${rider.id}&mode=${net ? "NET" : "GROSS"}&pay=${pay ? 1 : 0}`, TOPICS.riderMoney);
  const money = (v: number) => formatCurrency(v, list.currency);
  const amount = received ?? p?.cashToHandIn ?? 0;
  const left = p ? Math.round((p.cashToHandIn - amount) * 100) / 100 : 0;
  return (
    <Modal open onClose={onClose} title={`Settle with ${rider.name}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button isLoading={busy} disabled={!p || !!p.waiting} onClick={() => void run(() => call("/api/delivery/settlements", "POST", { action: "create", riderId: rider.id, mode: net ? "NET" : "GROSS", cashReceived: amount, payEarnings: pay, account, note, requestKey }), list.needsApproval ? "Sent for approval" : "Settlement recorded").then((ok) => ok && onSaved())}>{list.needsApproval ? "Send for approval" : "Record settlement"}</Button></>}>
      {!p ? error ? <Problem text={error} retry={refresh} /> : <Loading /> : (
        <div className="space-y-4 text-xs text-zinc-700">
          {p.waiting && <p className="rounded-xl bg-amber-50 p-3 font-semibold text-amber-900">Settlement {p.waiting} still waits for approval. Finish it first.</p>}
          <div className="space-y-1 rounded-xl bg-zinc-50 p-3"><Row label="Carried over" value={money(p.opening)} /><Row label={`Collected (${p.deliveries} deliveries)`} value={money(p.collected)} />{p.adjustments !== 0 && <Row label="Adjustments" value={money(p.adjustments)} />}<Row label="Already handed in" value={money(-p.submitted)} /><Row bold label="Cash owed to you" value={money(p.cashDue)} /></div>
          <div className="space-y-1 rounded-xl bg-zinc-50 p-3"><Row label="Delivery pay" value={money(p.earnings)} />{p.tips > 0 && <Row label="Tips" value={money(p.tips)} />}{p.bonuses > 0 && <Row label="Bonuses" value={money(p.bonuses)} />}{p.deductions > 0 && <Row label="Deductions" value={money(-p.deductions)} />}<Row bold label="Pay owed to the rider" value={money(p.earned)} /></div>
          {list.paidByPayroll ? <p className="text-zinc-500">Pay goes out with the salaries, so it is not paid here.</p> : <Check label="Pay the rider now" checked={pay} onChange={setPay} hint="Off: the pay stays open for later." />}
          {p.netAllowed && pay && <Check label="The rider keeps the pay from the cash" checked={net} onChange={(on) => { setNet(on); setReceived(null); }} hint={`Hands in ${money(p.cashDue)} less the pay.`} />}
          <div className="grid gap-3 sm:grid-cols-2"><NumberField label="Cash received now" step="any" value={amount} onChange={(v) => setReceived(v ?? 0)} hint={left > 0 ? `${money(left)} stays owed.` : left < 0 ? "More than is owed." : "Everything that is owed."} /><Account value={account} onChange={setAccount} /></div>
          {p.earningsToPay > 0 && <p className="font-semibold text-zinc-900">Give the rider {money(p.earningsToPay)} pay from the {ACCOUNTS.find(([id]) => id === account)![1].toLowerCase()}.</p>}
          <Field label="Note">{(f) => <input {...f} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={FIELD} />}</Field>
        </div>
      )}
    </Modal>
  );
}

function Quick({ kind, rider, currency, onClose, onSaved }: { kind: "handIn" | "adjust"; rider: Balance; currency: string; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState<number | null>(null);
  const [account, setAccount] = useState("1010");
  const [type, setType] = useState<string>("BONUS");
  const [note, setNote] = useState("");
  const [requestKey] = useState(() => crypto.randomUUID());
  const { busy, run } = useAction();
  const body = kind === "handIn" ? { action: kind, riderId: rider.id, amount, account, note, requestKey } : { action: kind, riderId: rider.id, kind: type, amount, note, requestKey };
  return (
    <Modal open size="sm" onClose={onClose} title={kind === "handIn" ? `Cash from ${rider.name}` : `Adjust ${rider.name}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button isLoading={busy} disabled={!amount} onClick={() => void run(() => call("/api/delivery/settlements", "POST", body), "Recorded").then((ok) => ok && onSaved())}>Record</Button></>}>
      <div className="space-y-3 text-xs">
        {kind === "adjust" && <Field label="What for" hint={ADJUST.find(([id]) => id === type)![2]}>{(p) => <select {...p} value={type} onChange={(e) => setType(e.target.value)} className={FIELD}>{ADJUST.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>}</Field>}
        <NumberField label="Amount" step="any" min={0.01} value={amount} onChange={setAmount} hint={kind === "handIn" ? `${formatCurrency(rider.cash, currency)} is held now.` : undefined} />{kind === "handIn" && <Account value={account} onChange={setAccount} />}
        <Field label={kind === "adjust" ? "Reason" : "Note"} required={kind === "adjust"}>{(p) => <input {...p} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={FIELD} />}</Field>
      </div>
    </Modal>
  );
}

function Details({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error, refresh } = useFetched<Full>(`/api/delivery/settlements/${id}`, TOPICS.riderMoney);
  const [amount, setAmount] = useState<number | null>(null);
  const [account, setAccount] = useState("1010");
  const [reason, setReason] = useState("");
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const { busy, run } = useAction();
  if (!data) return <BottomSheet title="Settlement" onClose={onClose}>{error ? <Problem text={error} retry={refresh} /> : <Loading />}</BottomSheet>;
  const { settlement: s, restaurant } = data;
  const money = (v: number) => formatCurrency(v, restaurant.currency);
  const send = (body: Record<string, unknown>, done: string) => void run(async () => { await call("/api/delivery/settlements", "POST", { id, ...body }); setRequestKey(crypto.randomUUID()); setReason(""); setAmount(null); await refresh(); }, done);
  return (
    <BottomSheet title={s.number} eyebrow={s.rider} onClose={onClose} footer={<a className={cn(LINK, "h-10")} href={`/api/delivery/settlements/${id}?format=pdf`} target="_blank"><FileText className="h-3.5 w-3.5" />Receipt (PDF)</a>}>
      <div className="space-y-4 text-xs text-zinc-700">
        <Pill name={s.status}>{STATUS[s.status] ?? s.status}</Pill>
        {s.disputeNote && <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-900">{s.disputeNote}</p>}
        <div className="space-y-1 rounded-xl bg-zinc-50 p-3"><Row label="Carried over" value={money(s.opening)} /><Row label="Collected" value={money(s.collected)} />{s.adjustments !== 0 && <Row label="Adjustments" value={money(s.adjustments)} />}<Row label="Handed in before" value={money(-s.submitted)} /><Row bold label="Cash owed" value={money(s.cashDue)} />{s.kept > 0 && <Row label="Kept as pay" value={money(-s.kept)} />}<Row label="Received" value={money(-s.cashReceived)} /><Row bold label="Still owed" value={money(s.outstanding)} /></div>
        <div className="space-y-1 rounded-xl bg-zinc-50 p-3"><Row label="Pay owed" value={money(s.earningsDue)} /><Row label="Paid out" value={money(s.earningsPaid)} />{s.kept > 0 && <Row label="Kept from cash" value={money(s.kept)} />}</div>
        <p>Prepared by {s.createdBy ?? "–"}, {when(s.createdAt)}.{s.approvedBy && ` Approved by ${s.approvedBy}${s.approvedAt ? `, ${when(s.approvedAt)}` : ""}.`}{s.note && ` ${s.note}`}</p>
        {s.status === "PENDING" && <Section title="Approval"><p>Someone other than {s.createdBy ?? "the person who prepared it"} approves this.</p><Button size="sm" className="h-10" isLoading={busy} onClick={() => send({ action: "approve" }, "Approved")}>Approve</Button></Section>}
        {s.outstanding > 0 && <Section title="Receive the rest"><div className="grid gap-3 sm:grid-cols-2"><NumberField label="Amount" step="any" value={amount ?? s.outstanding} onChange={setAmount} /><Account value={account} onChange={setAccount} /></div><Button size="sm" className="h-10" isLoading={busy} onClick={() => send({ action: "receive", amount: amount ?? s.outstanding, account, requestKey }, "Cash recorded")}>Record cash</Button></Section>}
        {s.status !== "CANCELLED" && <Section title={s.status === "DISPUTED" ? "Answer the dispute" : "Something wrong?"}><Field label={s.status === "DISPUTED" ? "Answer" : "Reason"}>{(p) => <input {...p} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={FIELD} />}</Field><div className="flex flex-wrap gap-2">{s.status === "DISPUTED" ? <Button size="sm" className="h-9" disabled={busy || reason.trim().length < 3} onClick={() => send({ action: "resolve", reason }, "Dispute answered")}>Close the dispute</Button> : <Button size="sm" className="h-9" variant="outline" disabled={busy || reason.trim().length < 3} onClick={() => send({ action: "dispute", reason }, "Marked as disputed")}>Dispute</Button>}{s.status === "PENDING" && <Button size="sm" className="h-9" variant="outline" disabled={busy || reason.trim().length < 3} onClick={() => send({ action: "cancel", reason }, "Cancelled")}>Cancel it</Button>}</div></Section>}
        {data.entries.length > 0 && <Section title="Pay included">{data.entries.map((e) => <Row key={e.id} label={`${when(e.at)} · ${e.note ?? e.kind.toLowerCase()}`} value={money(e.amount)} />)}</Section>}
      </div>
    </BottomSheet>
  );
}

export function SettlementsTab({ go, params }: { go: Go; params: URLSearchParams }) {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const riderId = params.get("rider") ?? "";
  const { data, error, refresh } = useFetched<SettlementList>(`/api/delivery/settlements?${new URLSearchParams({ page: String(page), ...(status ? { status } : {}), ...(riderId ? { riderId } : {}) })}`, TOPICS.riderMoney);
  const list = useKept(data);
  const [acting, setActing] = useState<{ kind: "settle" | "handIn" | "adjust"; rider: Balance } | null>(null);
  if (!list) return error ? <Problem text={error} retry={refresh} /> : <Loading />;
  const money = (v: number) => formatCurrency(v, list.currency);
  const close = () => setActing(null);
  const saved = () => { close(); void refresh(); };
  const balances = list.balances.filter((b) => !riderId || b.id === riderId);
  return (
    <div className="space-y-5">
      {error && <Problem text={error} retry={refresh} />}
      <section className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-bold text-zinc-900">Cash with riders <span className="ml-1 text-[11px] font-normal text-zinc-500">Customers&apos; cash and riders&apos; pay are kept apart.</span></h2>{riderId && <Button size="sm" variant="outline" className="h-9" onClick={() => go({ rider: null })}>All riders</Button>}</div>
        {!balances.length ? <Blank>No riders yet.</Blank> : <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{balances.map((r) => (
          <li key={r.id} className={cn(CARD, "space-y-3 text-xs")}><b className="block break-words text-sm text-zinc-900">{r.name}</b><div className="grid grid-cols-2 gap-2"><p className="min-w-0 rounded-xl bg-zinc-50 p-2"><span className="block text-[10px] text-zinc-500">Holds in cash</span><b className={cn("break-words tabular-nums", r.cash > 0 ? "text-amber-800" : "text-zinc-900")}>{wrappable(money(r.cash))}</b></p><p className="min-w-0 rounded-xl bg-zinc-50 p-2"><span className="block text-[10px] text-zinc-500">Pay owed</span><b className="break-words text-zinc-900 tabular-nums">{wrappable(money(r.earnings))}</b></p></div>
            <div className="flex flex-wrap gap-1.5"><Button size="sm" className="h-9" onClick={() => setActing({ kind: "settle", rider: r })}>Settle</Button><Button size="sm" variant="outline" className="h-9" disabled={r.cash <= 0} onClick={() => setActing({ kind: "handIn", rider: r })}>Receive cash</Button><Button size="sm" variant="ghost" className="h-9" onClick={() => setActing({ kind: "adjust", rider: r })}>Adjust</Button></div></li>))}</ul>}</section>
      <section className={cn(CARD, "space-y-3 text-xs")}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-bold text-zinc-900">Settlements</h2><select aria-label="Settlement status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={cn(FIELD, "w-auto")}><option value="">Any status</option>{Object.entries(STATUS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></div>
        {!list.rows.length ? <Blank>No settlements.</Blank> : <ul className="divide-y divide-zinc-100">{list.rows.map((s) => <li key={s.id}><button type="button" onClick={() => go({ settlement: s.id })} className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 py-2.5 text-left hover:bg-zinc-50"><span className="min-w-0"><b className="block text-zinc-900">{s.rider}</b><span className="text-[11px] text-zinc-500">{s.number} · {when(s.createdAt)}</span></span><span className="flex items-center gap-3"><span className="text-right tabular-nums"><b>{money(s.cashReceived)}</b>{s.outstanding > 0 && <span className="block text-[11px] text-amber-800">{money(s.outstanding)} still owed</span>}</span><Pill name={s.status}>{STATUS[s.status] ?? s.status}</Pill></span></button></li>)}</ul>}
        <Pager page={page} size={20} total={list.total} onPage={setPage} /></section>
      {acting?.kind === "settle" && <Settle rider={acting.rider} list={list} onClose={close} onSaved={saved} />}
      {acting && acting.kind !== "settle" && <Quick kind={acting.kind} rider={acting.rider} currency={list.currency} onClose={close} onSaved={saved} />}
      {params.get("settlement") && <Details key={params.get("settlement")} id={params.get("settlement")!} onClose={() => go({ settlement: null })} />}
    </div>
  );
}
