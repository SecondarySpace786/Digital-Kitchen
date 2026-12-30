"use client";

import React from "react";
import type { Wire } from "@/features/complaints/request";
import { call } from "@/features/complaints/request";
import { Field, FIELD } from "@/features/complaints/parts";
import { CAMPAIGN_STATUSES, PLACEHOLDERS, type CampaignStatus } from "@/lib/loyalty/campaigns";
import { cn } from "@/lib/utils";
import type { Catalog } from "@/services/loyalty/catalog.service";
import type { listSegments, listTemplates, previewMessage } from "@/services/campaigns/library.service";
import type { CampaignView, listMessages } from "@/services/campaigns/campaign.service";
import type { listAutomations } from "@/services/campaigns/automation.service";
import type { DesignData } from "@/lib/marketing/studio";

export type CatalogData = Wire<Catalog>;
export type Campaign = Wire<CampaignView>;
export type Segments = Wire<Awaited<ReturnType<typeof listSegments>>>;
export type Templates = Wire<Awaited<ReturnType<typeof listTemplates>>>;
export type Automations = Wire<Awaited<ReturnType<typeof listAutomations>>>;
export type Messages = Wire<Awaited<ReturnType<typeof listMessages>>>;
export type Preview = Awaited<ReturnType<typeof previewMessage>>;
export interface Design { id: string; name: string; imageUrl: string | null; data: DesignData }
export interface Rights { manage: boolean; approve: boolean }

export const LANGUAGES = [["en", "English"], ["ur", "Urdu"], ["roman", "Roman Urdu"]] as const;
export const send = <T,>(path: string, body: object) => call<T>(`/api/campaigns${path}`, "POST", body);

const TONE: Record<string, string> = {
  PENDING_APPROVAL: "border-amber-200 bg-amber-50 text-amber-800", SCHEDULED: "border-sky-200 bg-sky-50 text-sky-800", PROCESSING: "border-sky-200 bg-sky-50 text-sky-800",
  COMPLETED: "border-emerald-200 bg-emerald-50 text-emerald-800", FAILED: "border-rose-200 bg-rose-50 text-rose-800",
};
export const StatusTag = ({ status }: { status: string }) => <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold", TONE[status] ?? "border-zinc-200 bg-zinc-100 text-zinc-700")}>{CAMPAIGN_STATUSES[status as CampaignStatus] ?? status}</span>;

export const MESSAGE_STATUS: Record<string, string> = { QUEUED: "Waiting", SENDING: "Sending", SENT: "Sent", SUPPRESSED: "Not sent on purpose", FAILED: "Failed", CANCELLED: "Cancelled" };

/** A date and time in the restaurant's own clock, whatever the reader's device says. */
export const at = (iso: string | null, timeZone: string) => (iso ? new Date(iso).toLocaleString("en-GB", { timeZone, dateStyle: "medium", timeStyle: "short" }) : "–");

/** Subject and message, with buttons that add the personal details. */
export function WordingFields({ subject, body, onChange, subjectLabel = "Subject" }: { subject: string; body: string; onChange: (change: { subject?: string; body?: string }) => void; subjectLabel?: string }) {
  return (
    <div className="space-y-3">
      <Field label={subjectLabel} required>{(p) => <input {...p} dir="auto" required maxLength={150} value={subject} onChange={(e) => onChange({ subject: e.target.value })} className={FIELD} />}</Field>
      <Field label="Message" required>{(p) => <textarea {...p} dir="auto" required rows={6} maxLength={3000} value={body} onChange={(e) => onChange({ body: e.target.value })} className={FIELD} />}</Field>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">Add: {PLACEHOLDERS.map((name) => <button key={name} type="button" onClick={() => onChange({ body: `${body}${body && !/\s$/.test(body) ? " " : ""}{{${name}}}` })} className="min-h-8 cursor-pointer rounded-lg border border-zinc-200 px-2 font-semibold text-zinc-700 hover:bg-zinc-50">{name}</button>)}</div>
    </div>
  );
}

/** The email in its own frame, so its styles and ours never mix. */
export function MessagePreview({ preview, channels }: { preview: Preview; channels: string[] }) {
  return (
    <div className="space-y-3">
      <p className="text-[11px] text-zinc-500">Shown with made-up customer details.</p>
      {channels.includes("EMAIL") && <div><p className="mb-1 text-xs font-semibold text-zinc-700">Email: {preview.subject}</p><iframe title="Email preview" sandbox="" srcDoc={preview.html} className="h-96 w-full rounded-xl border border-zinc-200 bg-white" /></div>}
      {channels.some((c) => c !== "EMAIL") && <div dir="auto" className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800"><p className="font-bold">{preview.subject}</p><p className="mt-1 break-words whitespace-pre-line">{preview.body}</p></div>}
    </div>
  );
}
