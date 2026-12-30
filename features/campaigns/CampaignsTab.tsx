"use client";

import React, { useState } from "react";
import { Copy, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Blank, CARD, FIELD, Loading, Pager, Problem, Tag } from "@/features/complaints/parts";
import { useFetched } from "@/features/complaints/request";
import { useAction } from "@/features/loyalty/shared";
import { CAMPAIGN_STATUSES, CAMPAIGN_TYPES, EDITABLE, MESSAGE_CHANNELS, movesFor, type CampaignMove, type CampaignStatus } from "@/lib/loyalty/campaigns";
import { TOPICS } from "@/lib/realtime/topics";
import { cn, formatCurrency } from "@/lib/utils";
import { at, MESSAGE_STATUS, send, StatusTag, type Campaign, type Messages, type Rights } from "./shared";

const MOVE: Record<CampaignMove, string> = { submit: "Ask for approval", approve: "Approve", reject: "Send back", pause: "Pause", resume: "Resume", cancel: "Cancel campaign", retry: "Try again" };
const APPROVER: CampaignMove[] = ["approve", "reject", "resume", "retry"];

export function MessageLog({ campaignId, zone }: { campaignId?: string; zone: string }) {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, refresh } = useFetched<Messages>(`/api/campaigns?${new URLSearchParams({ view: "messages", page: String(page), ...(campaignId ? { campaignId } : {}), ...(status ? { status } : {}) })}`, TOPICS.campaigns);
  return (
    <div className="space-y-3 text-xs">
      <select aria-label="Message status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={cn(FIELD, "w-auto")}><option value="">All messages</option>{Object.entries(MESSAGE_STATUS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      {error && <Problem text={error} retry={refresh} />}
      {!data ? !error && <Loading /> : !data.rows.length ? <Blank>No messages here.</Blank> : <><ul className="divide-y divide-zinc-100">{data.rows.map((m) => <li key={m.id} className="flex items-start justify-between gap-3 py-2"><span className="min-w-0"><b className="break-words text-zinc-900">{m.customer}</b> <span className="text-zinc-500">{MESSAGE_CHANNELS[m.channel as "EMAIL"]}</span><span dir="auto" className="block break-words text-zinc-600">{m.subject}</span>{m.note && <span className="block text-rose-700">{m.note}</span>}</span><span className="shrink-0 text-right"><Tag>{MESSAGE_STATUS[m.status] ?? m.status}</Tag><span className="block text-[11px] text-zinc-500">{at(m.at, zone)}</span></span></li>)}</ul><Pager page={page} size={30} total={data.total} onPage={setPage} /></>}
    </div>
  );
}

export function CampaignsTab({ campaigns, zone, currency, rights, scheduledOnly, onNew, onEdit, refresh }: {
  campaigns: Campaign[]; zone: string; currency: string; rights: Rights; scheduledOnly?: boolean; onNew: () => void; onEdit: (campaign: Campaign) => void; refresh: () => Promise<unknown>;
}) {
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { busy, run } = useAction();
  const act = (body: object, done: string) => void run(() => send("", body), done).then(refresh);
  const move = (c: Campaign, m: CampaignMove) => {
    const ask = m === "approve" ? `Approve "${c.name}"? ${c.scheduledAt ? `It goes out ${at(c.scheduledAt, zone)}.` : "It starts sending right away."}` : m === "cancel" ? `Cancel "${c.name}"? Messages that are still waiting will not be sent.` : "";
    if (ask && !window.confirm(ask)) return;
    act({ action: "move", id: c.id, move: m }, "Campaign updated");
  };
  const rows = campaigns.filter((c) => (!scheduledOnly || ["PENDING_APPROVAL", "SCHEDULED", "PROCESSING", "PAUSED"].includes(c.status)) && (!status || c.status === status) && c.name.toLowerCase().includes(search.trim().toLowerCase()));
  if (scheduledOnly) rows.sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? ""));
  const shown = campaigns.find((c) => c.id === open);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input type="search" aria-label="Search campaigns" placeholder="Search campaigns" value={search} onChange={(e) => setSearch(e.target.value)} className={cn(FIELD, "min-w-40 flex-1")} />
        {!scheduledOnly && <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className={cn(FIELD, "w-auto")}><option value="">All statuses</option>{Object.entries(CAMPAIGN_STATUSES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}
        {rights.manage && <Button size="sm" className="h-10" onClick={onNew} leftIcon={<Plus className="h-3.5 w-3.5" />}>New campaign</Button>}
      </div>
      {!rows.length ? <Blank>{scheduledOnly ? "Nothing is planned." : "No campaigns here yet."}</Blank> : (
        <ul className="motion-stagger grid gap-3 lg:grid-cols-2">{rows.map((c) => {
          const m = c.messages;
          return (
            <li key={c.id} className={cn(CARD, "min-w-0 space-y-3 !p-4 text-xs")}>
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h3 className="text-sm font-bold break-words text-zinc-900">{c.name}</h3><p className="text-zinc-500">{CAMPAIGN_TYPES[c.type as "EVENT"]} · {c.channels.map((x) => MESSAGE_CHANNELS[x]).join(", ")}{c.createdByName && ` · ${c.createdByName}`}</p></div><StatusTag status={c.status} /></div>
              <p className="text-zinc-600">{c.scheduledAt ? `${at(c.scheduledAt, zone)}${c.repeat ? `, every ${c.repeat === "WEEKLY" ? "week" : "month"}` : ""}` : "As soon as it is approved"}</p>
              {c.statusNote && <p className="font-semibold text-amber-800">{c.statusNote}</p>}
              {c.round > 0 && <p className="text-zinc-600">{m.SENT} sent · {m.QUEUED + m.SENDING} waiting · {m.SUPPRESSED} left out · {m.FAILED} failed{c.offerId && ` · ${c.result.orders} orders, ${formatCurrency(c.result.revenue, currency)}`}</p>}
              <div className="flex flex-wrap gap-1.5 border-t border-zinc-100 pt-2">
                {rights.manage && EDITABLE.includes(c.status as CampaignStatus) && c.round === 0 && <Button size="sm" variant="outline" className="h-9" onClick={() => onEdit(c)} leftIcon={<Pencil className="h-3 w-3" />}>Edit</Button>}
                {movesFor(c.status).filter((x) => rights[APPROVER.includes(x) ? "approve" : "manage"]).map((x) => <Button key={x} size="sm" variant={x === "approve" ? "primary" : "outline"} className="h-9" disabled={busy} onClick={() => move(c, x)}>{MOVE[x]}</Button>)}
                {c.round > 0 && <Button size="sm" variant="outline" className="h-9" onClick={() => setOpen(c.id)}>Messages</Button>}
                {rights.approve && m.FAILED > 0 && ["COMPLETED", "PROCESSING"].includes(c.status) && <Button size="sm" variant="outline" className="h-9" disabled={busy} onClick={() => act({ action: "retry-failed", id: c.id }, "Failed messages are waiting again")}>Retry failed</Button>}
                {rights.manage && <Button size="sm" variant="ghost" className="h-9" disabled={busy} onClick={() => act({ action: "duplicate", id: c.id }, "Copy made")} leftIcon={<Copy className="h-3 w-3" />}>Duplicate</Button>}
                {rights.manage && c.round === 0 && ["DRAFT", "CANCELLED"].includes(c.status) && <Button size="sm" variant="ghost" className="h-9 text-rose-700" disabled={busy} onClick={() => window.confirm(`Delete "${c.name}"?`) && act({ action: "delete", id: c.id }, "Deleted")}>Delete</Button>}
              </div>
            </li>
          );
        })}</ul>
      )}
      {shown && <Modal open size="lg" onClose={() => setOpen(null)} title={shown.name} description="Every message of this campaign"><MessageLog campaignId={shown.id} zone={zone} /></Modal>}
    </div>
  );
}
