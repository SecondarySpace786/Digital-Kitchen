"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Blank, Field, FIELD, Loading, onDay, Problem, Section, Tag, when } from "@/features/complaints/parts";
import { call, useFetched, type Wire } from "@/features/complaints/request";
import { CONSENT_CHANNELS, type ConsentChannel } from "@/lib/loyalty/campaigns";
import { TOPICS } from "@/lib/realtime/topics";
import { newRequestId } from "@/features/marketing/api";
import { cn, formatCurrency } from "@/lib/utils";
import type { Catalog } from "@/services/loyalty/catalog.service";
import type { MemberDetail } from "@/services/loyalty/members.service";
import { MembershipCard } from "./MembershipCard";
import { Points, SOURCE, typeLabel, useAction, VOUCHER_STATUS } from "./shared";

const EVENTS: Record<string, string> = { JOINED: "Joined", UPGRADED: "Moved up", DOWNGRADED: "Moved down", ASSIGNED: "Level set by staff", RENEWED: "Level renewed", SUSPENDED: "Paused", REACTIVATED: "Reactivated", REWARD_GIVEN: "Given a reward", COUPON_GIVEN: "Given a coupon" };
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString("en-GB", { month: "long" }));
type Kind = "adjust" | "level" | "reward" | "coupon" | "suspend" | "dates";
type Day = { month: number; day: number } | null;

function DayField({ label, value, onChange }: { label: string; value: Day; onChange: (value: Day) => void }) {
  return (
    <div className="grid grid-cols-[1fr_5rem] gap-2">
      <Field label={`${label} month`}>{(p) => <select {...p} value={value?.month ?? ""} onChange={(e) => onChange(e.target.value ? { month: Number(e.target.value), day: value?.day ?? 1 } : null)} className={FIELD}><option value="">Not set</option>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>}</Field>
      <Field label="Day">{(p) => <input {...p} type="number" min={1} max={31} disabled={!value} value={value?.day ?? ""} onChange={(e) => value && onChange({ ...value, day: Number(e.target.value) })} className={FIELD} />}</Field>
    </div>
  );
}

function ActionForm({ kind, member, catalog, onDone }: { kind: Kind; member: Wire<MemberDetail>; catalog: Wire<Catalog>; onDone: () => void }) {
  const [choice, setChoice] = useState(kind === "level" ? member.level?.id ?? "" : "");
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const [birthday, setBirthday] = useState<Day>(member.birthday);
  const [anniversary, setAnniversary] = useState<Day>(member.anniversary);
  const [requestId] = useState(newRequestId);
  const { busy, run } = useAction();
  const body = {
    adjust: { points: Math.trunc(Number(points)), reason, requestId }, level: { levelId: choice || null, reason }, reward: { rewardId: choice, reason, requestId }, coupon: { offerId: choice, reason, requestId }, suspend: { reason }, dates: { birthday, anniversary },
  }[kind];
  const ready = kind === "dates" || (reason.trim().length >= 3 && (kind !== "adjust" || !!Math.trunc(Number(points))) && (!["reward", "coupon"].includes(kind) || !!choice));
  const options = kind === "level" ? catalog.levels.map((l) => [l.id, l.name]) : kind === "reward" ? catalog.rewards.filter((r) => r.isActive).map((r) => [r.id, r.name]) : catalog.offers.filter((o) => o.kind === "COUPON" && o.isActive).map((o) => [o.id, `${o.code} · ${o.name}`]);
  return (
    <form className="space-y-3 rounded-xl border border-amber-300 p-3" onSubmit={(e) => { e.preventDefault(); void run(() => call("/api/loyalty/members", "POST", { action: kind, customerId: member.customerId, ...body }), "Saved").then((ok) => ok && onDone()); }}>
      {kind === "adjust" && <Field label="Points to add or take away" hint={`Balance now: ${member.points}. Use a minus to take points away.`}>{(p) => <input {...p} type="number" step={1} value={points} onChange={(e) => setPoints(e.target.value)} className={FIELD} />}</Field>}
      {["level", "reward", "coupon"].includes(kind) && <Field label={kind === "level" ? "Membership level" : kind === "reward" ? "Reward, free of points" : "Coupon"} hint={kind === "level" ? "Stays until it runs out, whatever the member spends." : undefined}>{(p) => <select {...p} value={choice} onChange={(e) => setChoice(e.target.value)} className={FIELD}><option value="">{kind === "level" ? "By the usual rules" : "Choose"}</option>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>}</Field>}
      {kind === "dates" ? <><DayField label="Birthday" value={birthday} onChange={setBirthday} /><DayField label="Anniversary" value={anniversary} onChange={setAnniversary} /></>
        : <Field label="Reason" required hint="Kept in the member's history.">{(p) => <input {...p} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={FIELD} />}</Field>}
      <div className="flex gap-2"><Button type="submit" size="sm" disabled={!ready} isLoading={busy}>Save</Button><Button size="sm" variant="outline" onClick={onDone}>Cancel</Button></div>
    </form>
  );
}

export function MemberPanel({ id, catalog, mayManage, onClose }: { id: string; catalog: Wire<Catalog>; mayManage: boolean; onClose: () => void }) {
  const { data: member, error, refresh } = useFetched<Wire<MemberDetail>>(`/api/loyalty/members?id=${encodeURIComponent(id)}`, TOPICS.loyalty);
  const [kind, setKind] = useState<Kind | null>(null);
  const [tab, setTab] = useState<"points" | "rewards" | "history" | "consent">("points");
  const { busy, run } = useAction();
  const paused = member?.status === "SUSPENDED";
  const act = (body: object, success: string) => void run(() => call("/api/loyalty/members", "POST", { customerId: id, ...body }), success).then(refresh);
  const actions: [Kind, string][] = [["adjust", "Adjust points"], ["level", "Set level"], ["reward", "Give reward"], ["coupon", "Give coupon"], ["dates", "Birthday"]];
  return (
    <Modal open size="lg" onClose={onClose} title={member?.name ?? "Member"} description={member ? [member.number, member.phone, member.email].filter(Boolean).join(" · ") : undefined}>
      {error && <Problem text={error} retry={refresh} />}
      {!member ? !error && <Loading /> : (
        <div className="space-y-5 text-xs">
          <div className="grid gap-4 sm:grid-cols-2">
            <MembershipCard card={{ restaurant: catalog.restaurant.name, name: member.name ?? "Customer", number: member.number, cardToken: member.cardToken, points: member.points, level: member.level, next: member.next }} />
            <dl className="content-start space-y-2 text-zinc-600 [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_dd]:text-right [&_dd]:font-semibold [&_dd]:text-zinc-900">
              <div><dt>Joined</dt><dd>{onDay(member.joinedAt)}</dd></div>
              <div><dt>Orders that count</dt><dd>{member.stats.orders}</dd></div><div><dt>Spending that counts</dt><dd>{formatCurrency(member.stats.spend, catalog.restaurant.currency)}</dd></div>
              <div><dt>Level valid until</dt><dd>{member.levelUntil ? onDay(member.levelUntil) : "–"}{member.levelLocked && " (set by staff)"}</dd></div>
              <div><dt>Birthday</dt><dd>{member.birthday ? `${member.birthday.day} ${MONTHS[member.birthday.month - 1]}` : "Not given"}</dd></div>
              <div><dt>Friends invited</dt><dd>{member.invited}</dd></div>{member.invitedBy && <div><dt>Invited by</dt><dd>{member.invitedBy}</dd></div>}
              {member.next?.parts.map((part) => <div key={part.kind}><dt>To {member.next!.name}: {part.kind}</dt><dd>{part.have.toLocaleString()} of {part.need.toLocaleString()}</dd></div>)}
              {paused && <div className="!block rounded-lg border border-rose-200 bg-rose-50 p-2 font-semibold text-rose-800">Paused: {member.statusReason}</div>}
            </dl>
          </div>
          {mayManage && (kind ? <ActionForm key={kind} kind={kind} member={member} catalog={catalog} onDone={() => { setKind(null); void refresh(); }} /> : (
            <div className="flex flex-wrap gap-2">
              {actions.map(([value, label]) => <Button key={value} size="sm" variant="outline" className="h-9" onClick={() => setKind(value)}>{label}</Button>)}
              {paused ? <Button size="sm" className="h-9" isLoading={busy} onClick={() => act({ action: "reactivate" }, "Membership is active again")}>Reactivate</Button> : <Button size="sm" variant="outline" className="h-9 text-rose-700" onClick={() => setKind("suspend")}>Pause membership</Button>}
            </div>
          ))}
          <div role="tablist" aria-label="Member details" className="flex gap-1 overflow-x-auto border-b border-zinc-200">
            {([["points", "Points"], ["rewards", "Rewards and stamps"], ["history", "Membership"], ["consent", "Permissions"]] as const).map(([value, label]) => <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)} className={cn("min-h-10 shrink-0 cursor-pointer border-b-2 px-3 font-semibold", tab === value ? "border-amber-600 text-zinc-900" : "border-transparent text-zinc-500")}>{label}</button>)}
          </div>
          {tab === "points" && (member.entries.length ? (
            <ul className="divide-y divide-zinc-100">{member.entries.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-3 py-2"><span className="min-w-0"><b className="block text-zinc-900">{typeLabel(e.type)}</b><span className="break-words text-zinc-500">{e.reason}</span><span className="block text-[11px] text-zinc-500">{when(e.at)}{e.by && ` · ${e.by}`}{e.expiresAt && ` · until ${onDay(e.expiresAt)}`}</span></span>
                <span className="shrink-0 text-right"><Points value={e.points} /><span className="block text-[11px] tabular-nums text-zinc-500">{e.before} → {e.after}</span></span></li>
            ))}</ul>
          ) : <Blank>No points yet.</Blank>)}
          {tab === "rewards" && (
            <div className="space-y-4">
              {member.cards.length > 0 && <Section title="Stamp cards"><ul className="space-y-1.5">{member.cards.map((c) => <li key={c.id} className="flex justify-between gap-3"><span className="break-words">{c.name}</span><b className="shrink-0 tabular-nums">{c.current} of {c.target}{c.completed > 0 && `, completed ${c.completed}×`}</b></li>)}</ul></Section>}
              <Section title="Rewards">{member.vouchers.length ? (
                <ul className="divide-y divide-zinc-100">{member.vouchers.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-3 py-2"><span className="min-w-0"><b className="block break-words text-zinc-900">{v.name}</b><span className="text-zinc-500">{SOURCE[v.source] ?? v.source}{v.points > 0 && ` · ${v.points} points`}{v.status === "ACTIVE" && v.expiresAt && ` · until ${onDay(v.expiresAt)}`}{v.usedAt && ` · ${onDay(v.usedAt)}`}</span></span>
                    <span className="flex shrink-0 items-center gap-2"><Tag>{VOUCHER_STATUS[v.status] ?? v.status}</Tag>{mayManage && v.status === "ACTIVE" && <button type="button" disabled={busy} className="min-h-9 cursor-pointer font-semibold text-rose-700 underline" onClick={() => { const why = window.prompt(`Why cancel "${v.name}"? Points paid for it go back to the member.`); if (why) act({ action: "cancelVoucher", voucherId: v.id, reason: why }, "Reward cancelled"); }}>Cancel</button>}</span></li>
                ))}</ul>
              ) : <Blank>No rewards yet.</Blank>}</Section>
            </div>
          )}
          {tab === "history" && <ul className="divide-y divide-zinc-100">{member.events.map((e) => <li key={e.id} className="py-2"><b className="text-zinc-900">{EVENTS[e.kind] ?? e.kind}{e.to && `: ${e.from ? `${e.from} to ` : ""}${e.to}`}</b><span className="block break-words text-zinc-500">{[e.reason, e.by, when(e.at)].filter(Boolean).join(" · ")}</span></li>)}{!member.events.length && <Blank>Nothing yet.</Blank>}</ul>}
          {tab === "consent" && (
            <div className="space-y-3">
              <p className="text-zinc-500">Only the customer can change these, in their own Rewards screen or with the unsubscribe link in a message.</p>
              <ul className="grid gap-1.5 sm:grid-cols-2">{Object.entries(CONSENT_CHANNELS).map(([key, label]) => <li key={key} className="flex justify-between gap-2 rounded-lg border border-zinc-200 px-3 py-2"><span>{label}</span><b className={member.consents[key as ConsentChannel] ? "text-emerald-700" : "text-zinc-500"}>{member.consents[key as ConsentChannel] ? "Allowed" : "Not allowed"}</b></li>)}</ul>
              {member.consentEvents.length > 0 && <Section title="Changes"><ul className="space-y-1">{member.consentEvents.map((e) => <li key={e.id} className="text-zinc-600">{when(e.at)}: {CONSENT_CHANNELS[e.channel as ConsentChannel]} {e.granted ? "allowed" : "withdrawn"} ({e.source})</li>)}</ul></Section>}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
