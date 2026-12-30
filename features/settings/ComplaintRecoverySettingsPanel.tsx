"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { Field, FIELD, Section } from "@/features/complaints/parts";
import { call, messageOf, useFetched } from "@/features/complaints/request";
import { COMPLAINT_PRIORITIES, complaintStatusLabel } from "@/lib/cx/complaints";
import type { ComplaintSettings } from "@/lib/cx/complaint-settings";
import { TOPICS } from "@/lib/realtime/topics";
import type { categoriesOf } from "@/services/cx/complaint.service";
import { SettingsCard, Toggle, useSettingsForm } from "./parts";

type KeyOf<V> = { [K in keyof ComplaintSettings]: ComplaintSettings[K] extends V ? K : never }[keyof ComplaintSettings];
interface Group { title: string; toggles: [KeyOf<boolean>, string, string][]; numbers?: [KeyOf<number>, string, number, number, string?][] }

const GROUPS: Group[] = [
  { title: "Complaints from reviews", toggles: [
    ["detectFromReviews", "Find complaints in reviews", "Check every new review for a complaint."],
    ["createFromReviews", "Register them automatically", "Off: a manager confirms each one first."],
    ["analyseReviewText", "Read the written comment", "Off: only the star rating counts."],
    ["localDetection", "Built-in wording rules", "Works without internet services, in English, Urdu and Roman Urdu."],
    ["geminiAssist", "Google Gemini helps", "Sends the comment without names, phones or order numbers. Uses your Gemini key and may cost money."],
    ["reviewQueueEnabled", "Queue for unclear reviews", "A manager decides when the wording is not clear."],
  ], numbers: [["lowRatingThreshold", "Always a complaint at this many stars or fewer", 0, 3, "0 turns this off."]] },
  { title: "Returning customers", toggles: [
    ["recognitionEnabled", "Recognise returning customers", "Only a proven or staff-confirmed identity shows history."],
    ["returningAlertsEnabled", "Tell managers when they return", "One notice for each visit."],
    ["staffAlertsEnabled", "Instructions for each team", "Teams learn what to do, never why."],
    ["kitchenInstructionsEnabled", "Kitchen", "Quality checks on the ticket."],
    ["deliveryInstructionsEnabled", "Delivery", "A dispatch checklist."],
    ["bookingAlertsEnabled", "Bookings and waitlist", "Notes for reception."],
    ["posAlertsEnabled", "Counter (POS)", "Notes for the cashier."],
  ], numbers: [["attentionDays", "Keep giving extra care for (days)", 1, 365]] },
  { title: "Response and follow-up", toggles: [
    ["escalationEnabled", "Escalate when nobody answers", "Supervisor, then manager, then owner."],
    ["followUpRemindersEnabled", "Follow-up reminders", "Remind staff to contact the customer afterwards."],
  ], numbers: [
    ["supervisorMinutes", "To a supervisor after (minutes)", 1, 240], ["managerMinutes", "To a manager after (minutes)", 1, 480], ["ownerMinutes", "To the owner after (minutes)", 1, 1440],
    ["followUpDays", "Follow up after (days)", 1, 90],
  ] },
  { title: "Limits", toggles: [], numbers: [
    ["compensationApprovalLimit", "Managers approve compensation up to", 0, 1_000_000, "Only the owner approves more."],
    ["recurringThreshold", "Complaints that make a dish issue recurring", 2, 50], ["archiveAfterMonths", "Archive closed complaints after (months)", 0, 120, "0 keeps them listed. Nothing is ever deleted."],
  ] },
];

function Categories() {
  const { toast } = useToast();
  const { data, refresh } = useFetched<{ groups: Awaited<ReturnType<typeof categoriesOf>> }>("/api/cx/categories", TOPICS.settings);
  const [draft, setDraft] = useState({ group: "", name: "" });
  const save = async (group: string, name: string, isActive: boolean) => {
    try {
      await call("/api/cx/categories", "PUT", { group, name, isActive });
      setDraft({ group: "", name: "" });
      toast({ variant: "success", title: isActive ? "Category added" : "Category removed from the list" });
    } catch (problem) {
      toast({ variant: "error", title: messageOf(problem) });
    }
    await refresh();
  };
  const group = draft.group || data?.groups[0]?.group || "";
  return (
    <Section title="Complaint categories">
      {data?.groups.map((g) => (
        <details key={g.group} className="rounded-xl border border-zinc-200 px-3 py-2 text-xs">
          <summary className="cursor-pointer font-semibold text-zinc-800">{g.group} ({g.items.length})</summary>
          <ul className="mt-2 flex flex-wrap gap-1.5">{g.items.map((name) => <li key={name} className="flex items-center gap-1 rounded-full bg-zinc-100 pl-2.5 text-[11px] text-zinc-700">{name}<button type="button" aria-label={`Remove ${name}`} onClick={() => void save(g.group, name, false)} className="grid h-7 w-7 place-items-center rounded-full hover:bg-zinc-200 cursor-pointer">×</button></li>)}</ul>
        </details>
      ))}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Group" className="min-w-36 flex-1">{(p) => <select {...p} value={group} onChange={(event) => setDraft({ ...draft, group: event.target.value })} className={FIELD}>{data?.groups.map((g) => <option key={g.group}>{g.group}</option>)}</select>}</Field>
        <Field label="New category" className="min-w-36 flex-1">{(p) => <input {...p} maxLength={80} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} className={FIELD} />}</Field>
        <Button type="button" size="sm" variant="outline" className="h-10" disabled={draft.name.trim().length < 2} onClick={() => void save(group, draft.name.trim(), true)}>Add</Button>
      </div>
    </Section>
  );
}

export function ComplaintRecoverySettingsPanel() {
  const form = useSettingsForm<ComplaintSettings>("/api/restaurant/complaint-settings");
  const { settings, set } = form;
  return (
    <SettingsCard title="Complaints & Service Recovery" description="How complaints are found, who is told, and how quickly they are answered." icon={ShieldAlert} form={form}>
      {settings && (
        <>
          <Toggle label="Complaint management" hint="Off: no complaints are recorded and no history is shown." checked={settings.enabled} onChange={(enabled) => set({ enabled })} />
          {GROUPS.map((group) => (
            <Section key={group.title} title={group.title}>
              {group.toggles.length > 0 && <div className="grid gap-2.5 sm:grid-cols-2">{group.toggles.map(([key, label, hint]) => <Toggle key={key} label={label} hint={hint} checked={settings[key]} onChange={(on) => set({ [key]: on })} />)}</div>}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.numbers?.map(([key, label, min, max, hint]) => <Field key={key} label={label} hint={hint}>{(p) => <input {...p} type="number" required min={min} max={max} value={Number.isNaN(settings[key]) ? "" : settings[key]} onChange={(event) => set({ [key]: event.target.valueAsNumber })} className={FIELD} />}</Field>)}
                {group.title === "Response and follow-up" && (
                  <>
                    <Field label="Usual priority">{(p) => <select {...p} value={settings.defaultPriority} onChange={(event) => set({ defaultPriority: event.target.value as ComplaintSettings["defaultPriority"] })} className={FIELD}>{COMPLAINT_PRIORITIES.map((v) => <option key={v} value={v}>{complaintStatusLabel(v)}</option>)}</select>}</Field>
                    {COMPLAINT_PRIORITIES.map((v) => <Field key={v} label={`Resolve ${complaintStatusLabel(v).toLowerCase()} within (hours)`}>{(p) => <input {...p} type="number" required min={1} max={720} value={Number.isNaN(settings.resolveHours[v]) ? "" : settings.resolveHours[v]} onChange={(event) => set({ resolveHours: { ...settings.resolveHours, [v]: event.target.valueAsNumber } })} className={FIELD} />}</Field>)}
                  </>
                )}
              </div>
              {group.title === "Complaints from reviews" && <p className="text-xs text-zinc-500">Reviews from before this was switched on: <Link href="/dashboard/reviews" className="font-semibold text-amber-800 underline">scan previous reviews</Link>.</p>}
            </Section>
          ))}
          <Categories />
        </>
      )}
    </SettingsCard>
  );
}
