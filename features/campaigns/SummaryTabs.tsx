"use client";

import React from "react";
import { BarList } from "@/components/charts/BarList";
import { Button } from "@/components/ui/Button";
import { Blank, CARD } from "@/features/complaints/parts";
import { Chart } from "@/features/loyalty/OverviewTab";
import { useAction } from "@/features/loyalty/shared";
import { formatCurrency } from "@/lib/utils";
import { MessageLog } from "./CampaignsTab";
import { at, send, StatusTag, type Campaign, type Rights } from "./shared";

export interface Job { name: string; lastRunAt: string | null; lastStatus: string | null }
const Stat = ({ label, value, note }: { label: string; value: string; note?: string }) => <div className="min-w-0 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-xs"><p className="text-[11px] font-medium text-zinc-500">{label}</p><p className="mt-1 text-lg font-bold break-words text-zinc-900 tabular-nums">{value}</p>{note && <p className="text-[10px] text-zinc-500">{note}</p>}</div>;
const total = (list: Campaign[], pick: (c: Campaign) => number) => list.reduce((sum, c) => sum + pick(c), 0);
const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 1000) / 10}%` : "–");

export function CampaignOverview({ campaigns, jobs, zone, rights, refresh, onOpen }: { campaigns: Campaign[]; jobs: Job[]; zone: string; rights: Rights; refresh: () => Promise<unknown>; onOpen: (tab: "campaigns" | "scheduled") => void }) {
  const { busy, run } = useAction();
  const count = (...status: string[]) => campaigns.filter((c) => status.includes(c.status)).length;
  const next = campaigns.filter((c) => c.status === "SCHEDULED").sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? "")).slice(0, 5);
  const waiting = campaigns.filter((c) => c.status === "PENDING_APPROVAL");
  const list = (rows: Campaign[], empty: string) => rows.length ? <ul className="divide-y divide-zinc-100 text-xs">{rows.map((c) => <li key={c.id} className="flex items-center justify-between gap-2 py-2"><span className="min-w-0"><b className="break-words text-zinc-900">{c.name}</b><span className="block text-zinc-500">{c.scheduledAt ? at(c.scheduledAt, zone) : "As soon as it is approved"}</span></span><StatusTag status={c.status} /></li>)}</ul> : <Blank>{empty}</Blank>;
  return (
    <div className="space-y-4">
      <div className="motion-stagger grid grid-cols-2 gap-3 lg:grid-cols-6"><Stat label="Drafts" value={String(count("DRAFT"))} /><Stat label="Waiting for approval" value={String(waiting.length)} /><Stat label="Scheduled" value={String(count("SCHEDULED"))} /><Stat label="Sending now" value={String(count("PROCESSING"))} /><Stat label="Messages sent" value={total(campaigns, (c) => c.messages.SENT).toLocaleString()} /><Stat label="Orders from campaigns" value={total(campaigns, (c) => c.result.orders).toLocaleString()} note="Orders that used the coupon" /></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={CARD}><div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-bold text-zinc-900">Waiting for approval</h2><Button size="sm" variant="ghost" onClick={() => onOpen("campaigns")}>All campaigns</Button></div>{list(waiting, "Nothing to approve.")}</section>
        <section className={CARD}><div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-bold text-zinc-900">Coming up</h2><Button size="sm" variant="ghost" onClick={() => onOpen("scheduled")}>Schedule</Button></div>{list(next, "Nothing is planned.")}</section>
      </div>
      <section className={CARD}><div className="flex flex-wrap items-center justify-between gap-3 text-xs"><div><h2 className="text-sm font-bold text-zinc-900">Scheduler</h2><p className="text-zinc-500">{jobs.length ? jobs.map((j) => `${j.name === "daily" ? "Daily tasks" : "Messages and automations"}: ${at(j.lastRunAt, zone)}${j.lastStatus === "OK" || j.lastStatus === "RUNNING" ? "" : ` (${j.lastStatus})`}`).join(" · ") : "Has not run yet."}</p></div>{rights.approve && <Button size="sm" variant="outline" className="h-9" isLoading={busy} onClick={() => window.confirm("Send everything that is due now?") && void run(() => send("", { action: "run-now" }), "Everything due was handled").then(refresh)}>Run what is due</Button>}</div></section>
    </div>
  );
}

export function CampaignAnalytics({ campaigns, currency, zone }: { campaigns: Campaign[]; currency: string; zone: string }) {
  const sent = campaigns.filter((c) => c.round > 0);
  const delivered = total(sent, (c) => c.messages.SENT);
  const all = total(sent, (c) => c.messages.SENT + c.messages.FAILED + c.messages.SUPPRESSED);
  const customers = total(sent, (c) => c.result.customers);
  const money = (n: number) => formatCurrency(n, currency);
  const names = (pick: (c: Campaign) => number) => sent.map((c) => ({ name: c.name, value: pick(c), id: c.id })).filter((r) => r.value > 0).sort((a, b) => b.value - a.value).slice(0, 8).map((r, i, rows) => ({ name: rows.findIndex((x) => x.name === r.name) === i ? r.name : `${r.name} (${i + 1})`, value: r.value }));
  return (
    <div className="space-y-4">
      <div className="motion-stagger grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Sent" value={delivered.toLocaleString()} note={`${share(delivered, all)} of all messages`} /><Stat label="Left out" value={total(sent, (c) => c.messages.SUPPRESSED).toLocaleString()} note="Unsubscribed, paused or over the weekly limit" /><Stat label="Failed" value={total(sent, (c) => c.messages.FAILED).toLocaleString()} /><Stat label="Read in the app" value={total(sent, (c) => c.messages.READ).toLocaleString()} note="Email openings are not tracked" />
        <Stat label="Orders" value={total(sent, (c) => c.result.orders).toLocaleString()} note="By recipients who used the coupon" /><Stat label="Customers who ordered" value={customers.toLocaleString()} /><Stat label="Sales" value={money(total(sent, (c) => c.result.revenue))} /><Stat label="Discount given" value={money(total(sent, (c) => c.result.discount))} /></div>
      <div className="grid gap-4 lg:grid-cols-2"><Chart title="Messages sent"><BarList rows={names((c) => c.messages.SENT)} empty="No campaign was sent yet." /></Chart><Chart title="Sales from campaigns" note="Orders that used the campaign's coupon"><BarList rows={names((c) => c.result.revenue)} format={money} empty="No orders from campaigns yet." /></Chart></div>
      <section className={CARD}><h2 className="mb-3 text-sm font-bold text-zinc-900">All messages</h2><MessageLog zone={zone} /></section>
    </div>
  );
}
