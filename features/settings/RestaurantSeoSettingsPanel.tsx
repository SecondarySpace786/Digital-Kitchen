"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Circle, ExternalLink, Eye, EyeOff, Globe, Link2 } from "lucide-react";
import { useUnsaved } from "@/components/navigation/unsaved";
import { Button } from "@/components/ui/Button";
import { ImageUploadField } from "@/components/ui/ImageUploadField";
import { useToast } from "@/components/ui/ToastProvider";
import { Field, FIELD, Section } from "@/features/complaints/parts";
import { call, messageOf } from "@/features/complaints/request";
import { sharePicture } from "@/lib/image-url";
import { slugProblem } from "@/lib/seo/addresses";
import { languageOf } from "@/lib/seo/language";
import { restaurantPageWords, restaurantPicture } from "@/lib/seo/metadata";
import type { RestaurantSeoSettings } from "@/lib/seo/settings";
import { DESCRIPTION_LIMIT, MAX_CUISINES, TITLE_LIMIT } from "@/lib/seo/text";
import { slugify } from "@/lib/utils";
import type { SeoSettingsView } from "@/services/seo/settings.service";
import { SettingsCard, Toggle, useSettingsForm } from "./parts";

type Settings = RestaurantSeoSettings & { description: string };
type Form = ReturnType<typeof useSettingsForm<Settings, SeoSettingsView>>;
type View = SeoSettingsView;

const URL_KEY = "/api/restaurant/seo-settings";
const DESCRIPTION_MAX = 500;
const PAGE_NAMES: Record<View["pages"][number]["page"], string> = { profile: "Profile and menu", delivery: "Online ordering", book: "Table booking", reviews: "Reviews" };
const count = (text: string, max: number) => `${text.length} of ${max} letters`;

export function RestaurantSeoSettingsPanel({ mayRename }: { mayRename: boolean }) {
  const form = useSettingsForm<Settings, View>(URL_KEY);
  useUnsaved(form.changed);
  const { data, settings } = form;
  return (
    <div className="space-y-6">
      <SettingsCard title="SEO & Search Visibility" description="What people find on Google and see when your link is shared." icon={Globe} form={form}>
        {data && settings && <SeoFields form={form} data={data} settings={settings} />}
      </SettingsCard>
      {data && <AddressCard data={data} mayRename={mayRename} refresh={form.refresh} />}
      {data && <HealthCard health={data.health} unsaved={form.changed} />}
    </div>
  );
}

function SeoFields({ form: { set }, data, settings }: { form: Form; data: View; settings: Settings }) {
  const input = (p: object, key: "customTitle" | "city" | "area" | "googleMapsUrl" | "instagramUrl" | "facebookUrl", max: number, extra: React.InputHTMLAttributes<HTMLInputElement>) =>
    <input {...p} {...extra} maxLength={max} value={settings[key]} onChange={(event) => set({ [key]: event.target.value })} className={FIELD} />;
  return (
    <>
      {data.restaurant.isDemo && <p className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">This is the demo. You can try everything here, but the demo is never shown to search engines.</p>}
      <Section title="Visibility">
        <div className="grid gap-2.5 sm:grid-cols-2">
          <Toggle label="Public profile" hint="A page with your menu, prices, hours and contact details." checked={settings.publicProfileEnabled} onChange={(on) => set({ publicProfileEnabled: on })} />
          <Toggle label="Show in search engines" hint="Off: pages keep working for people with the link, but search engines are asked not to list them." checked={settings.allowIndexing} onChange={(on) => set({ allowIndexing: on })} />
        </div>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {data.pages.map(({ page, path, searchable }) => (
            <li key={page} className="flex min-h-10 items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3 text-xs">
              <span className="flex min-w-0 items-center gap-1.5 text-zinc-700">
                {searchable ? <Eye aria-hidden className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <EyeOff aria-hidden className="h-3.5 w-3.5 shrink-0 text-zinc-500" />}
                <span><span className="font-semibold">{PAGE_NAMES[page]}</span>: {searchable ? "may be listed" : "not listed"}</span>
              </span>
              {(page !== "profile" || settings.publicProfileEnabled) && <a href={path} target="_blank" rel="noopener noreferrer" aria-label={`Open ${PAGE_NAMES[page]}`} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"><ExternalLink className="h-3.5 w-3.5" /></a>}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="About your restaurant">
        <Field label="Description" hint={`Shown on your public pages. ${count(settings.description, DESCRIPTION_MAX)}`}>
          {(p) => <textarea {...p} {...languageOf(settings.description)} rows={3} maxLength={DESCRIPTION_MAX} value={settings.description} onChange={(event) => set({ description: event.target.value })} className={FIELD} />}
        </Field>
        <CuisineField value={settings.cuisines} onChange={(cuisines) => set({ cuisines })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="City">{(p) => input(p, "city", 60, { placeholder: "e.g. Gujrat" })}</Field>
          <Field label="Area">{(p) => input(p, "area", 80, { placeholder: "e.g. Model Town" })}</Field>
        </div>
        <p className="text-[11px] text-zinc-500">Name, address, phone and opening hours are changed under <Link href="/dashboard/settings?section=general" className="font-semibold underline">General &amp; Restaurant Profile</Link>.</p>
      </Section>

      <Section title="Title and description in search results">
        <Toggle label="Write them for me" hint="Made from your name, city, kind of food and description, and kept up to date." checked={settings.autoGenerate} onChange={(on) => set({ autoGenerate: on })} />
        {!settings.autoGenerate && (
          <>
            <Field label="Title" hint={`Empty: the automatic title is used. ${count(settings.customTitle, TITLE_LIMIT)}`}>{(p) => input(p, "customTitle", TITLE_LIMIT, { placeholder: data.auto.title })}</Field>
            <Field label="Description for search results" hint={`Empty: the automatic one is used. ${count(settings.customDescription, DESCRIPTION_LIMIT)}`}>
              {(p) => <textarea {...p} rows={2} maxLength={DESCRIPTION_LIMIT} placeholder={data.auto.description} value={settings.customDescription} onChange={(event) => set({ customDescription: event.target.value })} className={FIELD} />}
            </Field>
          </>
        )}
      </Section>

      <Section title="Links and sharing">
        <ImageUploadField label="Picture for shared links" folder="branding" value={settings.socialImageUrl} onChange={(socialImageUrl) => set({ socialImageUrl })} placeholder="Empty: your cover or logo is used" />
        <p className="text-[11px] text-zinc-500">Best as JPG or PNG, 1200 × 630.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Google Maps link">{(p) => input(p, "googleMapsUrl", 500, { type: "url", placeholder: "https://maps.app.goo.gl/…" })}</Field>
          <Field label="Instagram">{(p) => input(p, "instagramUrl", 200, { type: "url", placeholder: "https://instagram.com/…" })}</Field>
          <Field label="Facebook">{(p) => input(p, "facebookUrl", 200, { type: "url", placeholder: "https://facebook.com/…" })}</Field>
        </div>
      </Section>

      <Previews data={data} settings={settings} />
    </>
  );
}

/** Keeps the words as typed, so that a comma or a space does not disappear while writing. */
function CuisineField({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const read = (text: string) => text.split(/[,،]/).map((name) => name.trim().slice(0, 40)).filter(Boolean).slice(0, MAX_CUISINES);
  const same = typed !== null && read(typed).join() === value.join();
  return (
    <Field label="Kind of food" hint={`Separate with commas, up to ${MAX_CUISINES}.`}>
      {(p) => <input {...p} value={same ? typed : value.join(", ")} placeholder="Pakistani, BBQ, Fast Food" onChange={(event) => { setTyped(event.target.value); onChange(read(event.target.value)); }} className={FIELD} />}
    </Field>
  );
}

function Previews({ data, settings }: { data: View; settings: Settings }) {
  const facts = { ...data.restaurant, ...data.branding, description: settings.description, seo: settings };
  const { title, description } = restaurantPageWords("profile", facts);
  const picture = restaurantPicture(facts)?.url;
  const host = data.restaurant.siteUrl.replace(/^https?:\/\//, "");
  const hidden = !settings.publicProfileEnabled || !settings.allowIndexing || data.restaurant.isDemo;
  return (
    <Section title="Preview">
      <div className="grid gap-3 md:grid-cols-2">
        <figure className="min-w-0 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
          <figcaption className="text-[11px] font-semibold text-zinc-500">Search result, roughly</figcaption>
          {hidden
            ? <p className="mt-2 text-xs text-zinc-600">Nothing: search engines are asked not to list this restaurant.</p>
            : <div className="mt-2 min-w-0"><p className="truncate text-xs text-zinc-600">{host} › restaurants › {data.restaurant.slug}</p><p {...languageOf(title)} className="mt-0.5 line-clamp-2 break-words text-base font-medium text-blue-700">{title}</p><p {...languageOf(description)} className="mt-0.5 line-clamp-3 break-words text-xs text-zinc-700">{description}</p></div>}
        </figure>
        <figure className="min-w-0 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50/70">
          <figcaption className="px-4 pt-4 text-[11px] font-semibold text-zinc-500">Shared on WhatsApp or Facebook, roughly</figcaption>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picture ? sharePicture(picture, { width: 600, height: 315 }) : "/og/tableos.png"} alt="" className="mt-2 aspect-[1200/630] w-full bg-zinc-100 object-cover" />
          <div className="p-3"><p {...languageOf(title)} className="line-clamp-1 break-words text-xs font-bold text-zinc-900">{title}</p><p {...languageOf(description)} className="line-clamp-2 break-words text-[11px] text-zinc-600">{description}</p></div>
        </figure>
      </div>
    </Section>
  );
}

function AddressCard({ data, mayRename, refresh }: { data: View; mayRename: boolean; refresh: () => Promise<unknown> | void }) {
  const { toast } = useToast();
  const [typed, setTyped] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const { slug, siteUrl, formerSlugs, isDemo } = data.restaurant;
  const wanted = slugify(typed ?? slug);
  const problem = typed === null || wanted === slug ? null : slugProblem(wanted);
  const changed = typed !== null && wanted !== slug;
  const editable = mayRename && !isDemo;

  const rename = async () => {
    setSaving(true);
    try {
      const saved = await call<{ slug: string }>("/api/restaurant/address", "POST", { slug: wanted });
      await refresh();
      setTyped(null);
      setAsking(false);
      toast({ variant: "success", title: `Your address is now ${saved.slug}` });
    } catch (error) {
      toast({ variant: "error", title: messageOf(error) });
    }
    setSaving(false);
  };

  return (
    <form onSubmit={(event) => { event.preventDefault(); setAsking(true); }} className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><Link2 className="h-4.5 w-4.5" /></div>
        <div className="min-w-0"><h3 className="text-sm font-bold text-zinc-900">Public web address</h3><p className="break-all text-xs text-zinc-500">{siteUrl}/restaurants/{wanted || slug}</p></div>
      </div>
      {editable ? (
        <>
          <Field label="Name in your address" error={problem ?? undefined} hint="English letters, numbers and dashes.">
            {(p) => <input {...p} value={typed ?? slug} maxLength={60} autoCapitalize="none" spellCheck={false} onChange={(event) => { setTyped(event.target.value); setAsking(false); }} className={FIELD} />}
          </Field>
          {asking && changed && !problem ? (
            <div role="alert" className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
              <p>Change <b>{slug}</b> to <b>{wanted}</b>? Printed QR codes and shared links with the old name keep working. Search engines need some time to show the new address.</p>
              <div className="flex flex-wrap gap-2"><Button size="sm" isLoading={saving} onClick={() => void rename()}>Change address</Button><Button size="sm" variant="outline" disabled={saving} onClick={() => setAsking(false)}>Keep the old one</Button></div>
            </div>
          ) : <Button type="submit" size="sm" variant="outline" disabled={!changed || Boolean(problem)}>Change address</Button>}
        </>
      ) : <p className="text-xs text-zinc-600">{isDemo ? "The demo keeps its own address." : "Only the owner can change the address."}</p>}
      {formerSlugs.length > 0 && <p className="text-[11px] text-zinc-500">Earlier names that still lead here: {formerSlugs.join(", ")}</p>}
    </form>
  );
}

function HealthCard({ health, unsaved }: { health: View["health"]; unsaved: boolean }) {
  return (
    <section aria-labelledby="seo-health" className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="seo-health" className="text-sm font-bold text-zinc-900">SEO health</h3>
        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">{health.passed} of {health.total} done</span>
      </div>
      <div role="progressbar" aria-labelledby="seo-health" aria-valuemin={0} aria-valuemax={health.total} aria-valuenow={health.passed} className="h-2 overflow-hidden rounded-full bg-zinc-100"><div className="h-full rounded-full bg-amber-500" style={{ width: `${health.score}%` }} /></div>
      <p className="text-[11px] text-zinc-500">Each check counts the same. This measures how complete your information is, not your position on Google.{unsaved && " Save your changes to check them."}</p>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {health.checks.map((check) => (
          <li key={check.id} className="flex items-start gap-2 rounded-xl bg-zinc-50 px-3 py-2.5 text-xs">
            {check.passed ? <CheckCircle2 aria-label="Done" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <Circle aria-label="Missing" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />}
            <div className="min-w-0">
              <p className="font-semibold text-zinc-800">{check.label}{check.required && !check.passed && <span className="ml-1.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">Needed</span>}</p>
              {!check.passed && <p className="text-[11px] text-zinc-600">{check.tip}{check.href && <> <Link href={check.href} className="font-semibold text-amber-700 underline">Open</Link></>}</p>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
