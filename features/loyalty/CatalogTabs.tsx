"use client";

import { sizedImage } from "@/lib/image-url";
import React, { useState } from "react";
import { Copy, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Blank, CARD, onDay, Tag } from "@/features/complaints/parts";
import { call, type Wire } from "@/features/complaints/request";
import type { TimeWindow } from "@/lib/loyalty/benefits";
import { CHANNEL_LABELS, type Channel } from "@/lib/loyalty/program";
import { cn, formatCurrency } from "@/lib/utils";
import type { Catalog } from "@/services/loyalty/catalog.service";
import { benefitText } from "./BenefitFields";
import { LevelEditor, OfferEditor, RewardEditor, StampEditor, windowText, type Level, type Offer, type Reward, type Stamp } from "./editors";
import { LevelIcon } from "./MembershipCard";
import { useAction } from "./shared";

export interface CatalogTabProps { catalog: Wire<Catalog>; mayManage: boolean; refresh: () => Promise<unknown> }

function useRecords(kind: "level" | "reward" | "offer" | "card", refresh: () => Promise<unknown>) {
  const { busy, run } = useAction();
  const remove = (id: string, name: string) => {
    if (!window.confirm(`Remove "${name}"? If customers already used it, it is switched off and kept for their history.`)) return;
    void run(() => call("/api/loyalty/catalog", "DELETE", { kind, id }), "Removed").then(refresh);
  };
  return { busy, run, remove };
}

const Head = ({ text, mayManage, label, onAdd, children }: { text: string; mayManage: boolean; label: string; onAdd: () => void; children?: React.ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-2"><p className="max-w-xl text-xs text-zinc-500">{text}</p>{mayManage && <div className="flex flex-wrap gap-2">{children}<Button size="sm" className="h-9" onClick={onAdd} leftIcon={<Plus className="h-3.5 w-3.5" />}>{label}</Button></div>}</div>
);

function Item({ title, off, tags, lines, picture, mayManage, busy, onEdit, onRemove, extra }: { title: React.ReactNode; off: boolean; tags?: React.ReactNode; lines: (string | false | null | undefined)[]; picture?: string | null; mayManage: boolean; busy: boolean; onEdit: () => void; onRemove: () => void; extra?: React.ReactNode }) {
  return (
    <li className={cn(CARD, "flex min-w-0 flex-col gap-2 !p-4 text-xs", off && "border-dashed")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- owners may link pictures from any host */}
      {picture && <img src={sizedImage(picture, 640)} alt="" loading="lazy" className="h-28 w-full rounded-xl object-cover" />}
      <div className="flex items-start justify-between gap-2"><h3 className="min-w-0 text-sm font-bold break-words text-zinc-900">{title}</h3><span className="flex shrink-0 flex-wrap justify-end gap-1">{off && <Tag>Off</Tag>}{tags}</span></div>
      <div className="flex-1 space-y-0.5 text-zinc-600">{lines.filter(Boolean).map((line, i) => <p key={i} className={cn("break-words", i === 0 && "font-semibold text-zinc-800")}>{line}</p>)}</div>
      {mayManage && <div className="flex flex-wrap gap-1.5 border-t border-zinc-100 pt-2"><Button size="sm" variant="outline" className="h-9" onClick={onEdit} leftIcon={<Pencil className="h-3 w-3" />}>Edit</Button>{extra}<Button size="sm" variant="ghost" className="h-9 text-rose-700" disabled={busy} onClick={onRemove} leftIcon={<Trash2 className="h-3 w-3" />}>Remove</Button></div>}
    </li>
  );
}
const GRID = "motion-stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3";
const between = (from: string | null, to: string | null) => (from || to) && `${from ? `From ${onDay(from)}` : ""}${from && to ? " " : ""}${to ? `${from ? "to" : "Until"} ${onDay(to)}` : ""}`;
const channelText = (channels: string[]) => !!channels.length && `Only ${channels.map((c) => CHANNEL_LABELS[c as Channel].toLowerCase()).join(", ")}`;

export function LevelsTab({ catalog, mayManage, refresh }: CatalogTabProps) {
  const [editing, setEditing] = useState<Level | "new" | null>(null);
  const { busy, run, remove } = useRecords("level", refresh);
  const { levels, settings, restaurant } = catalog;
  const money = (n: number) => formatCurrency(n, restaurant.currency);
  return (
    <div className="space-y-4">
      <Head text={`Members move up by themselves when an order is finished${settings.levels.downgrade ? `, and may move down when a level runs out after ${settings.levels.validDays} days` : ""}. ${settings.levels.periodDays ? `The last ${settings.levels.periodDays} days count.` : "Everything ever bought counts."}`} mayManage={mayManage} label="Add level" onAdd={() => setEditing("new")}>
        {levels.length > 0 && <Button size="sm" variant="outline" className="h-9" isLoading={busy} onClick={() => void run(() => call("/api/loyalty/catalog", "POST", { kind: "review-levels" }), "Levels are up to date").then(refresh)} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>Apply to all members</Button>}
      </Head>
      {!levels.length ? <Blank>No levels yet. {mayManage && <button type="button" disabled={busy} className="cursor-pointer font-semibold text-amber-800 underline" onClick={() => void run(() => call("/api/loyalty/catalog", "POST", { kind: "standard-levels" }), "Levels added").then(refresh)}>Add Bronze, Silver, Gold, Platinum and VIP</button>}</Blank> : (
        <ul className={GRID}>{levels.map((l) => <Item key={l.id} mayManage={mayManage} busy={busy} off={!l.isActive} onEdit={() => setEditing(l)} onRemove={() => remove(l.id, l.name)}
          title={<span className="flex items-center gap-2"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white" style={{ background: l.color }}><LevelIcon name={l.icon} className="h-4 w-4" /></span>{l.name}</span>} tags={<Tag>{l.members} members</Tag>}
          lines={[[l.minSpend > 0 && `Spend ${money(l.minSpend)}`, l.minOrders > 0 && `${l.minOrders} orders`, l.minPoints > 0 && `${l.minPoints} points`].filter(Boolean).join(settings.levels.match === "ALL" ? " and " : " or ") || "Open to every member", l.multiplier !== 1 && `${l.multiplier}× points`, l.discountPercent > 0 && `${l.discountPercent}% off every order`, l.birthdayPoints > 0 && `${l.birthdayPoints} extra birthday points`, ...l.benefits]} />)}</ul>
      )}
      {editing && <LevelEditor catalog={catalog} value={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => void refresh()} />}
    </div>
  );
}

export function RewardsTab({ catalog, mayManage, refresh }: CatalogTabProps) {
  const [editing, setEditing] = useState<Reward | "new" | null>(null);
  const { busy, remove } = useRecords("reward", refresh);
  return (
    <div className="space-y-4">
      <Head text="Customers swap points for these. The points are set aside straight away and come back if the reward is never used." mayManage={mayManage} label="Add reward" onAdd={() => setEditing("new")} />
      {!catalog.rewards.length ? <Blank>No rewards yet.</Blank> : (
        <ul className={GRID}>{catalog.rewards.map((r) => <Item key={r.id} title={r.name} mayManage={mayManage} busy={busy} off={!r.isActive} picture={r.imageUrl} onEdit={() => setEditing(r)} onRemove={() => remove(r.id, r.name)} tags={<Tag>{r.points.toLocaleString()} points</Tag>}
          lines={[benefitText(r.type, r.config, catalog), r.description, r.minOrder > 0 && `Orders over ${formatCurrency(r.minOrder, catalog.restaurant.currency)}`, r.quantity !== null && `${Math.max(0, r.quantity - r.claimed)} of ${r.quantity} left`, r.levelIds.length > 0 && `For ${catalog.levels.filter((l) => r.levelIds.includes(l.id)).map((l) => l.name).join(", ")}`, channelText(r.channels), between(r.startsAt, r.endsAt), `Claimed ${r.claimed} times`]} />)}</ul>
      )}
      {editing && <RewardEditor catalog={catalog} value={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => void refresh()} />}
    </div>
  );
}

export function CouponsTab({ catalog, mayManage, refresh }: CatalogTabProps) {
  const [editing, setEditing] = useState<{ kind: "COUPON" | "HAPPY_HOUR"; value: Offer | null } | null>(null);
  const { busy, run, remove } = useRecords("offer", refresh);
  const money = (n: number) => formatCurrency(n, catalog.restaurant.currency);
  const list = (kind: "COUPON" | "HAPPY_HOUR") => catalog.offers.filter((o) => o.kind === kind);
  const item = (o: Offer) => (
    <Item key={o.id} mayManage={mayManage} busy={busy} off={!o.isActive || (!!o.endsAt && new Date(o.endsAt) < new Date())} title={o.code ? <span className="font-mono">{o.code}</span> : o.name} tags={<Tag>Used {o.used}{o.usageLimit ? ` of ${o.usageLimit}` : ""}</Tag>} onEdit={() => setEditing({ kind: o.kind as "COUPON", value: o })} onRemove={() => remove(o.id, o.code ?? o.name)}
      extra={o.code && <Button size="sm" variant="ghost" className="h-9" onClick={() => void run(() => navigator.clipboard.writeText(o.code!), "Code copied")} leftIcon={<Copy className="h-3 w-3" />}>Copy</Button>}
      lines={[benefitText(o.type, o.config, catalog), o.code && o.name, o.description, windowText(o.window as TimeWindow | null), o.minOrder > 0 && `Orders over ${money(o.minOrder)}`, o.firstOrderOnly && "First order only", o.birthdayOnly && "On a birthday only", o.perCustomer !== null && `${o.perCustomer} per customer`, o.levelIds.length > 0 && `For ${catalog.levels.filter((l) => o.levelIds.includes(l.id)).map((l) => l.name).join(", ")}`, o.customerIds.length > 0 && `For ${o.customerIds.length} chosen customers`, channelText(o.channels), between(o.startsAt, o.endsAt), `${money(o.given)} given so far`]} />
  );
  return (
    <div className="space-y-6">
      <section className="space-y-4"><Head text="Codes that customers enter in their cart, or that you enter at the counter." mayManage={mayManage} label="Add coupon" onAdd={() => setEditing({ kind: "COUPON", value: null })} />{list("COUPON").length ? <ul className={GRID}>{list("COUPON").map(item)}</ul> : <Blank>No coupons yet.</Blank>}</section>
      <section className="space-y-4"><h2 className="text-sm font-bold text-zinc-900">Happy hours</h2><Head text="Applied by themselves during the hours you choose. If two overlap, each dish gets the better one." mayManage={mayManage} label="Add happy hour" onAdd={() => setEditing({ kind: "HAPPY_HOUR", value: null })} />{list("HAPPY_HOUR").length ? <ul className={GRID}>{list("HAPPY_HOUR").map(item)}</ul> : <Blank>No happy hours yet.</Blank>}</section>
      {editing && <OfferEditor catalog={catalog} {...editing} onClose={() => setEditing(null)} onSaved={() => void refresh()} />}
    </div>
  );
}

export function StampsTab({ catalog, mayManage, refresh }: CatalogTabProps) {
  const [editing, setEditing] = useState<Stamp | "new" | null>(null);
  const { busy, remove } = useRecords("card", refresh);
  const names = (c: Stamp) => [...catalog.menu.dishes.filter((d) => c.productIds.includes(d.id)), ...catalog.menu.categories.filter((x) => c.categoryIds.includes(x.id))].map((x) => x.name).join(", ") || "any dish";
  return (
    <div className="space-y-4">
      <Head text="Stamps are added when an order is paid and finished, and taken back if it is refunded." mayManage={mayManage} label="Add stamp card" onAdd={() => setEditing("new")} />
      {!catalog.cards.length ? <Blank>No stamp cards yet.</Blank> : (
        <ul className={GRID}>{catalog.cards.map((c) => { const reward = c.reward as { name: string; type: string; config: object }; return <Item key={c.id} title={c.name} mayManage={mayManage} busy={busy} off={!c.isActive} onEdit={() => setEditing(c)} onRemove={() => remove(c.id, c.name)} tags={<Tag>{c.target} stamps</Tag>}
          lines={[`${reward.name}: ${benefitText(reward.type, reward.config, catalog)}`, `${c.mode === "VISIT" ? "One stamp for each order with" : "One stamp for each"} ${names(c)}`, c.description, c.validDays !== null && `Fill it within ${c.validDays} days`, !c.repeatable && "Once per customer", between(c.startsAt, c.endsAt), `${c.customers} customers collecting, ${c.completed} cards completed`]} />; })}</ul>
      )}
      {editing && <StampEditor catalog={catalog} value={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => void refresh()} />}
    </div>
  );
}
