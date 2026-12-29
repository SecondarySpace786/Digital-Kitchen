"use client";

import React, { useState } from "react";
import { AlertTriangle, Globe, ShieldAlert, X } from "lucide-react";
import {
  COMMON_ALLERGENS,
  type DietaryPreferences,
} from "@/lib/cx/allergens";
import { CX_LANGUAGES, cxT, type CxLanguage } from "@/lib/cx/i18n";
import { cn } from "@/lib/utils";

interface GuestAllergyBarProps {
  lang: CxLanguage;
  onChangeLang: (lang: CxLanguage) => void;
  prefs: DietaryPreferences;
  onChangePrefs: (prefs: DietaryPreferences) => void;
}

export function GuestAllergyBar({
  lang,
  onChangeLang,
  prefs,
  onChangePrefs,
}: GuestAllergyBarProps) {
  const [open, setOpen] = useState(false);

  const toggleAllergen = (name: string) => {
    const exists = prefs.allergens.includes(name);
    onChangePrefs({
      ...prefs,
      allergens: exists
        ? prefs.allergens.filter((a) => a !== name)
        : [...prefs.allergens, name],
    });
  };

  const activeCount =
    prefs.allergens.length +
    Number(prefs.vegetarianOnly) +
    Number(prefs.veganOnly) +
    Number(prefs.glutenFreeOnly);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Language switcher */}
        <div className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
          <Globe className="ml-2 h-3.5 w-3.5 text-amber-600" />
          {CX_LANGUAGES.map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => onChangeLang(item.code)}
              className={cn(
                "cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
                lang === item.code
                  ? "bg-zinc-900 text-white"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              )}
            >
              {item.nativeLabel}
            </button>
          ))}
        </div>

        {/* Allergy / dietary trigger */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors",
            activeCount > 0
              ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
              : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          )}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          {cxT(lang, "allergiesTitle")}
          {activeCount > 0 && (
            <span className="rounded-full bg-amber-600 px-1.5 py-0.2 text-[10px] text-white">
              {activeCount}
            </span>
          )}
        </button>
      </div>

      {open && (
        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/40 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-zinc-100">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              {cxT(lang, "allergiesTitle")}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="cursor-pointer rounded-md p-1 text-zinc-500 hover:bg-white/70"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {(
              [
                ["vegetarianOnly", "Vegetarian"],
                ["veganOnly", "Vegan"],
                ["glutenFreeOnly", "Gluten-Free"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() =>
                  onChangePrefs({ ...prefs, [key]: !prefs[key] })
                }
                className={cn(
                  "cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  prefs[key]
                    ? "border-emerald-500 bg-emerald-600 text-white"
                    : "border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {COMMON_ALLERGENS.map((allergen) => {
              const selected = prefs.allergens.includes(allergen);
              return (
                <button
                  key={allergen}
                  type="button"
                  onClick={() => toggleAllergen(allergen)}
                  className={cn(
                    "cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                    selected
                      ? "border-rose-500 bg-rose-600 text-white"
                      : "border-zinc-200 bg-white text-zinc-700 hover:border-rose-300 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                  )}
                >
                  No {allergen}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[10px] text-zinc-500">
            Allergy alerts are highlighted on dishes and shared with kitchen staff. Cross-contact may still occur in a shared kitchen.
          </p>
        </div>
      )}
    </div>
  );
}
