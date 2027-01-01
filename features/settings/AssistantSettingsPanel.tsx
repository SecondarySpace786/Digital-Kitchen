"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, Bot } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { call, messageOf } from "@/features/complaints/request";
import { marketingApi } from "@/features/marketing/api";
import { stateVariant } from "@/features/marketing/GeminiIndicator";
import { canVisit, isOwner, type AccessSubject } from "@/lib/access";
import { LANGUAGE_NAMES } from "@/lib/ai/language";
import { ANSWER_LANGUAGES, RETENTION_DAYS, type AiSettingsData } from "@/lib/ai/settings";
import { ANALYTICS } from "@/lib/analytics/pages";
import type { AssistantUsage } from "@/services/ai/settings.service";
import { SettingsCard, Toggle, useSettingsForm } from "./parts";

const SELECT = "mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-amber-500";
const LABEL = "block text-xs font-semibold text-zinc-900";
const HINT = "mt-1 block text-[11px] font-normal text-zinc-500";
const LINK = "font-semibold text-amber-700 underline underline-offset-2";
const ORIGINS: Record<string, string> = { records: "From your records", gemini: "With Gemini", sample: "Sample text", app: "Built-in replies" };
const keptFor = (days: number) => (days ? (days === 365 ? "One year" : `${days} days`) : "Do not save them");

/** How the staff assistant behaves, what it may send to Gemini, and how much it is used. */
export function AssistantSettingsPanel({ viewer }: { viewer: AccessSubject }) {
  const { toast } = useToast();
  const form = useSettingsForm<AiSettingsData, { usage: AssistantUsage }>("/api/restaurant/ai-settings?view=manage");
  const { settings, data, set, refresh } = form;
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [test, setTest] = useState<string | null>(null);

  // The open chat shows or hides its microphone and its Gemini button without a reload.
  useEffect(() => { if (data) window.dispatchEvent(new Event("tableos-ai-settings-changed")); }, [data]);

  const work = async (job: () => Promise<void>) => {
    setBusy(true);
    await job();
    setBusy(false);
  };
  const testConnection = () => work(async () => {
    setTest(null);
    try {
      const { textModelListed } = await marketingApi<{ textModelListed: boolean }>("status", { test: "connection" });
      setTest(textModelListed ? "The key works and the configured text model exists. Whether it can answer shows after the first real request." : "The key works, but the configured text model is not available for it.");
    } catch (error) { setTest(messageOf(error)); }
    await refresh();
  });
  const clear = () => work(async () => {
    try {
      const { deleted } = await call<{ deleted: number }>("/api/restaurant/ai-settings", "DELETE");
      toast({ variant: "success", title: deleted ? `${deleted} conversations deleted` : "There were no conversations" });
      await refresh();
    } catch (error) { toast({ variant: "error", title: messageOf(error) }); }
    setClearing(false);
  });

  const usage = data?.usage;
  return (
    <div className="space-y-6">
      <SettingsCard title="Assistant Settings" description="Language, voice, prepared changes, privacy and limits" icon={Bot} form={form}>
        {settings && (
          <>
            {usage && !usage.ready && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">One database step is left. Until <code>prisma/phase10.sql</code> is applied, the assistant answers questions but cannot save settings, conversations or prepared changes.</p>}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className={LABEL}>Answer language<select value={settings.language} onChange={(e) => set({ language: e.target.value as AiSettingsData["language"] })} className={SELECT}>{ANSWER_LANGUAGES.map((l) => <option key={l} value={l}>{l === "auto" ? "Same as the question" : LANGUAGE_NAMES[l]}</option>)}</select></label>
              <label className={LABEL}>Keep conversations for<select value={settings.retentionDays} onChange={(e) => set({ retentionDays: Number(e.target.value) as AiSettingsData["retentionDays"] })} className={SELECT}>{RETENTION_DAYS.map((d) => <option key={d} value={d}>{keptFor(d)}</option>)}</select><span className={HINT}>Each person sees only their own.</span></label>
              <label className={LABEL}>Gemini requests a day<input type="number" min={0} max={1000} value={settings.dailyGemini} onChange={(e) => set({ dailyGemini: Math.min(1000, Math.max(0, Math.round(Number(e.target.value)))) })} className={SELECT} /><span className={HINT}>For this restaurant. 0 means never.</span></label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Toggle label="Voice" hint="Microphone and reading aloud, through the person's own browser" checked={settings.voice} onChange={(voice) => set({ voice })} />
              <Toggle label="Briefings" hint="Morning, afternoon, closing, weekly and monthly summaries" checked={settings.briefings} onChange={(briefings) => set({ briefings })} />
              <Toggle label="Prepare changes" hint="Expenses, purchase orders, bookings and more. Each one needs a person to confirm it" checked={settings.actions} onChange={(actions) => set({ actions })} />
              <Toggle label="Let Gemini understand unusual questions" hint="Sends only the question, with phone numbers and emails hidden" checked={settings.geminiHelp} onChange={(geminiHelp) => set({ geminiHelp })} />
              <Toggle label="Let Gemini explain answers" hint="Sends the totals of that answer, never names. On Google's free tier, Google may use and review what is sent" checked={settings.shareTotals} onChange={(shareTotals) => set({ shareTotals })} />
            </div>
            <p className="text-[11px] text-zinc-500">
              {isOwner(viewer.role) && <>Choose who may use the assistant under <Link href="/dashboard/staff?tab=roles" className={LINK}>Roles &amp; Permissions</Link>. </>}
              {canVisit(viewer, ANALYTICS.reports.path) && <>To receive reports by email, set up <Link href={`${ANALYTICS.reports.path}?tab=scheduled`} className={LINK}>Scheduled Reports</Link>.</>}
            </p>
          </>
        )}
      </SettingsCard>

      {usage && (
        <section className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs" aria-labelledby="assistant-usage">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><Activity className="h-4.5 w-4.5" /></div>
              <div className="min-w-0"><h3 id="assistant-usage" className="text-sm font-bold text-zinc-900">Assistant Usage</h3><p className="text-xs text-zinc-500">The last {usage.days} days, counted from saved conversations and real Gemini requests</p></div>
            </div>
            {usage.status && <Badge variant={stateVariant(usage.status.connection.state)}>{usage.status.simulated ? "Sample answers, no Gemini" : `Gemini: ${usage.status.connection.state}`}</Badge>}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            {([["Questions", usage.questions], ["Gemini requests", usage.gemini.total], ["Successful", usage.gemini.successful], ["Failed", usage.gemini.failed], ["Tokens sent", usage.gemini.inputTokens], ["Tokens received", usage.gemini.outputTokens], ["Estimated cost", `USD ${usage.gemini.costUsd.toFixed(4)}`], ["Model", usage.gemini.models.join(", ") || "None used yet"]] as const).map(([name, value]) => (
              <div key={name} className="min-w-0 rounded-xl border border-zinc-100 bg-zinc-50/70 p-3"><dt className="text-[11px] text-zinc-500">{name}</dt><dd className="mt-0.5 font-bold break-words text-zinc-900">{typeof value === "number" ? value.toLocaleString("en-US") : value}</dd></div>
            ))}
          </dl>
          {(!!usage.topics.length || !!usage.byOrigin.length || !!usage.actions.length) && (
            <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
              <List title="Asked most" rows={usage.topics.map((t) => [t.name, String(t.count)])} />
              <List title="Answered" rows={usage.byOrigin.map((o) => [ORIGINS[o.origin] ?? o.origin, `${o.count}, about ${(o.averageMs / 1000).toFixed(1)} s`])} />
              <List title="Prepared changes" rows={usage.actions.map((a) => [a.status.charAt(0) + a.status.slice(1).toLowerCase(), String(a.count)])} />
            </div>
          )}
          <p className="text-[11px] text-zinc-500">Cost is an estimate from Google&apos;s published prices. Google offers no API for the remaining quota; see it in <a href="https://aistudio.google.com/rate-limit" target="_blank" rel="noreferrer" className={LINK}>Google AI Studio</a>.</p>
          {test && <p role="status" className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700">{test}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void testConnection()}>Test Gemini connection</Button>
            <Button type="button" size="sm" variant="outline" disabled={busy || !usage.ready} onClick={() => setClearing(true)}>Delete all conversations</Button>
          </div>
        </section>
      )}
      <Modal open={clearing} onClose={() => setClearing(false)} title="Delete all conversations?">
        <p className="text-sm text-zinc-700">This removes the saved assistant conversations of everyone in this restaurant. It cannot be undone. Your restaurant&apos;s records stay as they are.</p>
        <div className="mt-4 flex justify-end gap-2"><Button type="button" size="sm" variant="outline" onClick={() => setClearing(false)}>Keep them</Button><Button type="button" size="sm" isLoading={busy} onClick={() => void clear()}>Delete all</Button></div>
      </Modal>
    </div>
  );
}

const List = ({ title, rows }: { title: string; rows: string[][] }) => rows.length ? (
  <div><p className="mb-1.5 font-bold text-zinc-900">{title}</p><dl className="divide-y divide-zinc-100">{rows.map(([name, value]) => <div key={name} className="flex justify-between gap-3 py-1"><dt className="min-w-0 truncate text-zinc-500">{name}</dt><dd className="shrink-0 font-semibold text-zinc-900">{value}</dd></div>)}</dl></div>
) : null;
