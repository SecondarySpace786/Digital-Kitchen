"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Circle, Globe, Save, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import {
  DEFAULT_RESTAURANT_SEO_SETTINGS,
  type RestaurantSeoSettings,
} from "@/lib/seo/engine";

interface HealthCheck {
  id: string;
  label: string;
  passed: boolean;
  tip: string;
}

export function RestaurantSeoSettingsPanel() {
  const { toast } = useToast();
  const [seo, setSeo] = useState<RestaurantSeoSettings>(DEFAULT_RESTAURANT_SEO_SETTINGS);
  const [restaurantName, setRestaurantName] = useState("My Restaurant");
  const [slug, setSlug] = useState("my-restaurant");
  const [cuisinesInput, setCuisinesInput] = useState("");
  const [health, setHealth] = useState<{ checklistScore: number; checks: HealthCheck[] } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/restaurant/seo-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setSeo(data.seo);
        setRestaurantName(data.restaurant.name);
        setSlug(data.restaurant.slug);
        setCuisinesInput((data.seo.cuisines ?? []).join(", "));
        setHealth(data.health);
      })
      .catch(() => undefined);
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const cuisines = cuisinesInput
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean)
        .slice(0, 8);
      const res = await fetch("/api/restaurant/seo-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...seo, cuisines }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save SEO settings");
      setSeo(data.seo);
      setHealth(data.health);
      toast({ variant: "success", title: "SEO & search visibility settings saved" });
    } catch (err) {
      toast({ variant: "error", title: err instanceof Error ? err.message : "Error saving SEO" });
    } finally {
      setSaving(false);
    }
  };

  const previewTitle =
    !seo.autoGenerate && seo.customTitle
      ? seo.customTitle
      : `${restaurantName}${seo.city ? ` ${seo.city}` : ""} | Menu, Prices and Online Ordering`;
  const previewDesc =
    !seo.autoGenerate && seo.customDescription
      ? seo.customDescription
      : `Explore ${restaurantName}${seo.city ? ` in ${seo.city}` : ""}, discover the latest menu, check prices, book a table, and order online.`;

  return (
    <div className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
            <Globe className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              SEO &amp; Search Visibility
            </h3>
            <p className="text-xs text-zinc-500">
              Control Google indexing, automatic metadata, cuisine tags, and social link previews.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => void save()} isLoading={saving}>
          <Save className="mr-1.5 h-3.5 w-3.5" /> Save SEO
        </Button>
      </div>

      {/* Google-Style Preview */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-800/40">
        <p className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          <Search className="h-3 w-3" /> Search Preview (Estimate)
        </p>
        <p className="text-xs text-zinc-500">tableos.app › delivery › {slug}</p>
        <p className="mt-0.5 text-base font-medium text-blue-700 dark:text-blue-400">{previewTitle}</p>
        <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300">{previewDesc}</p>
      </div>

      {/* Toggles */}
      <div className="grid gap-2 sm:grid-cols-3">
        {(
          [
            ["publicProfileEnabled", "Enable Public Profile"],
            ["allowIndexing", "Allow Search Indexing"],
            ["autoGenerate", "Auto-Generate Metadata"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex cursor-pointer items-center justify-between rounded-xl border border-zinc-100 bg-zinc-50/70 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-800/40">
            <span className="font-medium">{label}</span>
            <input
              type="checkbox"
              checked={seo[key]}
              onChange={(e) => setSeo({ ...seo, [key]: e.target.checked })}
              className="h-4 w-4 accent-amber-600"
            />
          </label>
        ))}
      </div>

      {/* Fields */}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span className="font-semibold">City</span>
          <input value={seo.city} onChange={(e) => setSeo({ ...seo, city: e.target.value })} placeholder="e.g. Gujrat" className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold">Area / Locality</span>
          <input value={seo.area} onChange={(e) => setSeo({ ...seo, area: e.target.value })} placeholder="e.g. Model Town" className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
        </label>
        <label className="space-y-1 text-xs sm:col-span-2">
          <span className="font-semibold">Cuisine Categories (comma-separated)</span>
          <input value={cuisinesInput} onChange={(e) => setCuisinesInput(e.target.value)} placeholder="Pakistani, BBQ, Fast Food, Burgers" className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
        </label>
        {!seo.autoGenerate && (
          <>
            <label className="space-y-1 text-xs sm:col-span-2">
              <span className="flex justify-between font-semibold">
                <span>Custom SEO Title</span>
                <span className="text-zinc-400">{seo.customTitle.length}/70</span>
              </span>
              <input maxLength={70} value={seo.customTitle} onChange={(e) => setSeo({ ...seo, customTitle: e.target.value })} className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
            </label>
            <label className="space-y-1 text-xs sm:col-span-2">
              <span className="flex justify-between font-semibold">
                <span>Custom Meta Description</span>
                <span className="text-zinc-400">{seo.customDescription.length}/170</span>
              </span>
              <textarea maxLength={170} rows={2} value={seo.customDescription} onChange={(e) => setSeo({ ...seo, customDescription: e.target.value })} className="w-full rounded-xl border border-zinc-200 bg-white p-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800" />
            </label>
          </>
        )}
      </div>

      {/* SEO Health Checklist */}
      {health && (
        <div className="space-y-2 border-t border-zinc-100 pt-4 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold">Internal Completeness Checklist</span>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-800">
              {health.checklistScore}% Complete
            </span>
          </div>
          <p className="text-[10px] text-zinc-400">
            Internal metadata checklist only — not an official Google ranking score.
          </p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {health.checks.map((c) => (
              <div key={c.id} className="flex items-start gap-2 rounded-lg bg-zinc-50 px-2.5 py-2 text-[11px] dark:bg-zinc-800/40">
                {c.passed ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                ) : (
                  <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                )}
                <div>
                  <p className="font-semibold text-zinc-800 dark:text-zinc-200">{c.label}</p>
                  {!c.passed && <p className="text-[10px] text-zinc-500">{c.tip}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
