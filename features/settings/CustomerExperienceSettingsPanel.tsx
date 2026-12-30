"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import { Field, FIELD, Section } from "@/features/complaints/parts";
import { REQUEST_KIND_META, REQUEST_KINDS } from "@/lib/cx/service-requests";
import type { CustomerExperienceSettings } from "@/lib/cx/settings";
import { SettingsCard, Toggle, useSettingsForm } from "./parts";

type Key = { [K in keyof CustomerExperienceSettings]: CustomerExperienceSettings[K] extends boolean ? K : never }[keyof CustomerExperienceSettings];

const GROUPS: { title: string; toggles: [Key, string, string][] }[] = [
  { title: "Ordering", toggles: [
    ["guestOrderingEnabled", "Guest ordering", "Guests order after scanning the table's QR code, without an account."],
    ["groupOrderingEnabled", "Group ordering", "Guests at one table build one order from their own phones."],
    ["recommendationsEnabled", "Suggestions", "Suggest dishes from your real orders and menu."],
    ["favouritesEnabled", "Favourites and recently viewed", "Guests can save dishes and find them again."],
    ["reorderEnabled", "Order again", "Repeat an earlier order at today's prices."],
    ["showPrepTime", "Preparation times", "Show how long each dish usually takes."],
    ["showIngredientsAndAllergens", "Ingredients and allergens", "Show them, and warn guests about their own allergies."],
  ] },
  { title: "Splitting the bill", toggles: [
    ["individualPaymentsEnabled", "Pay for your own dishes", "Each guest can pay their own part."],
    ["sharedDishSplittingEnabled", "Shared dishes", "Divide a shared dish between the people who had it."],
    ["customSplitEnabled", "Custom amounts", "Guests choose how much to pay, up to what is owed."],
  ] },
  { title: "Service", toggles: [
    ["waiterRequestsEnabled", "Requests to the waiter", "Guests can ask for the things ticked below."],
    ["gamesEnabled", "Waiting games", "Small games while the food is being cooked."],
    ["feedbackEnabled", "Reviews", "Guests can rate their visit."],
    ["complaintsEnabled", "Private complaints", "Guests can tell a manager about a problem privately."],
    ["customerNotificationsEnabled", "Live updates for guests", "Tell guests when their order, request or payment changes."],
  ] },
];
const LANGUAGES = [["en", "English"], ["ur", "Urdu"], ["roman", "Roman Urdu"]] as const;

export function CustomerExperienceSettingsPanel() {
  const form = useSettingsForm<CustomerExperienceSettings>("/api/restaurant/cx-settings");
  const { settings, set } = form;
  const flip = <T,>(list: readonly T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  return (
    <SettingsCard title="Customer Experience" description="What guests can do on their phone at the table." icon={Sparkles} form={form}>
      {settings && (
        <>
          <Section title="Welcome and languages">
            <Field label="Welcome message">{(p) => <input {...p} required maxLength={200} value={settings.welcomeMessage} onChange={(event) => set({ welcomeMessage: event.target.value })} className={FIELD} />}</Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <fieldset><legend className="text-xs font-semibold text-zinc-700">Languages guests can choose</legend>
                <div className="mt-1 flex flex-wrap gap-3">{LANGUAGES.map(([code, label]) => <label key={code} className="flex min-h-10 cursor-pointer items-center gap-1.5 text-xs text-zinc-700"><input type="checkbox" className="accent-amber-600" checked={settings.supportedLanguages.includes(code)} disabled={settings.defaultLanguage === code} onChange={() => set({ supportedLanguages: flip(settings.supportedLanguages, code) })} />{label}</label>)}</div>
              </fieldset>
              <Field label="First language shown">{(p) => <select {...p} value={settings.defaultLanguage} onChange={(event) => set({ defaultLanguage: event.target.value as CustomerExperienceSettings["defaultLanguage"] })} className={FIELD}>{LANGUAGES.filter(([code]) => settings.supportedLanguages.includes(code)).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select>}</Field>
            </div>
          </Section>
          {GROUPS.map((group) => (
            <Section key={group.title} title={group.title}>
              <div className="grid gap-2.5 sm:grid-cols-2">{group.toggles.map(([key, label, hint]) => <Toggle key={key} label={label} hint={hint} checked={settings[key]} onChange={(on) => set({ [key]: on })} />)}</div>
              {group.title === "Ordering" && settings.groupOrderingEnabled && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Joining a group order">{(p) => <select {...p} value={settings.groupJoinRule} onChange={(event) => set({ groupJoinRule: event.target.value as "OPEN" | "APPROVAL" })} className={FIELD}><option value="OPEN">Anyone at the table joins</option><option value="APPROVAL">The organizer lets people in</option></select>}</Field>
                  <Field label="Most people in one group">{(p) => <input {...p} type="number" min={2} max={50} required value={settings.maxGroupParticipants || ""} onChange={(event) => set({ maxGroupParticipants: Number(event.target.value) })} className={FIELD} />}</Field>
                </div>
              )}
              {group.title === "Service" && settings.waiterRequestsEnabled && (
                <fieldset><legend className="text-xs font-semibold text-zinc-700">Requests guests can send</legend>
                  <div className="mt-1 flex flex-wrap gap-x-4">{REQUEST_KINDS.map((kind) => <label key={kind} className="flex min-h-9 cursor-pointer items-center gap-1.5 text-xs text-zinc-700"><input type="checkbox" className="accent-amber-600" checked={settings.requestKinds.includes(kind)} disabled={settings.requestKinds.length === 1 && settings.requestKinds[0] === kind} onChange={() => set({ requestKinds: flip(settings.requestKinds, kind) })} />{REQUEST_KIND_META[kind].label}</label>)}</div>
                </fieldset>
              )}
            </Section>
          ))}
        </>
      )}
    </SettingsCard>
  );
}
