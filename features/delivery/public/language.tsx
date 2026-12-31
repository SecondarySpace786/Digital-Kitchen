"use client";

import React from "react";
import { useStored } from "@/features/guest/useStored";
import { CX_LANGUAGES, directionOf, translator, type CxLanguage } from "@/lib/cx/i18n";
import { cn } from "@/lib/utils";

const LOCALE: Record<CxLanguage, string> = { en: "en-GB", roman: "en-GB", ur: "ur-PK" };

/** The guest's language, shared with the table ordering page of the same restaurant. */
export function useGuestLanguage(slug: string, timezone?: string) {
  const [chosen, setLang] = useStored<CxLanguage | null>(`tableos_lang_${slug}`, null);
  const lang = chosen ?? "en";
  const clock = (iso: string, day = false) => new Intl.DateTimeFormat(LOCALE[lang], { hour: "numeric", minute: "2-digit", timeZone: timezone, ...(day ? { weekday: "short", day: "numeric", month: "short" } : {}) }).format(new Date(iso));
  return { lang, setLang, t: translator(lang), dir: directionOf(lang) as "ltr" | "rtl", clock };
}
export type GuestLanguage = ReturnType<typeof useGuestLanguage>;

export function LanguagePicker({ language: { lang, setLang, t } }: { language: GuestLanguage }) {
  return (
    <div role="group" aria-label={t("language")} className="inline-flex rounded-xl border border-zinc-200 bg-white p-0.5">
      {CX_LANGUAGES.map((l) => <button key={l.code} type="button" aria-pressed={lang === l.code} aria-label={l.label} onClick={() => setLang(l.code)} className={cn("min-h-8 cursor-pointer rounded-lg px-2.5 text-xs font-semibold", lang === l.code ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100")}>{l.short}</button>)}
    </div>
  );
}
