"use client";

import React, { useEffect, useState } from "react";
import { Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import {
  DEFAULT_CX_SETTINGS,
  type CustomerExperienceSettings,
} from "@/lib/cx/settings";

const TOGGLES: Array<{ key: keyof CustomerExperienceSettings; label: string; hint: string }> = [
  { key: "guestOrderingEnabled", label: "Guest Ordering (No Sign-Up)", hint: "Allow guests to order directly after scanning a table QR code." },
  { key: "groupOrderingEnabled", label: "Shared Table / Group Ordering", hint: "Let multiple guests join the same table session from their phones." },
  { key: "individualPaymentsEnabled", label: "Individual Payments", hint: "Allow each guest to pay for their own items." },
  { key: "sharedDishSplittingEnabled", label: "Shared Dish Splitting", hint: "Split drinks, fries, and desserts evenly across participants." },
  { key: "customSplitEnabled", label: "Custom Split Amounts", hint: "Allow guests to enter a custom payment amount up to the balance." },
  { key: "recommendationsEnabled", label: "Smart Recommendations", hint: "Show deterministic meal, drink, and dessert suggestions." },
  { key: "favouritesEnabled", label: "Favourite Dishes & Recently Viewed", hint: "Let guests bookmark dishes and view recently browsed items." },
  { key: "reorderEnabled", label: "One-Tap Reorder", hint: "Allow reordering previous dishes with fresh price verification." },
  { key: "gamesEnabled", label: "Waiting Games", hint: "Enable lightweight table games while food is being prepared." },
  { key: "feedbackEnabled", label: "Guest Reviews", hint: "Allow customers to submit star ratings and written feedback." },
  { key: "complaintsEnabled", label: "Private Complaints", hint: "Route complaints privately to management separate from public reviews." },
  { key: "waiterRequestsEnabled", label: "Quick Waiter Requests", hint: "Enable Call Waiter, water, tissues, cutlery, and bill requests." },
  { key: "showPrepTime", label: "Show Preparation Times", hint: "Display honest estimated prep time ranges on dishes and orders." },
  { key: "showIngredientsAndAllergens", label: "Show Allergens & Dietary Labels", hint: "Warn guests when disclosed allergens conflict with their preferences." },
  { key: "customerNotificationsEnabled", label: "Live Customer Notifications", hint: "Show real-time order, waiter, and payment updates to guests." },
];

export function CustomerExperienceSettingsPanel() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<CustomerExperienceSettings>(DEFAULT_CX_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/restaurant/cx-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.settings) setSettings(data.settings);
      })
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/restaurant/cx-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings");
      setSettings(data.settings);
      toast({ variant: "success", title: "Customer experience settings saved" });
    } catch (err) {
      toast({
        variant: "error",
        title: err instanceof Error ? err.message : "Could not save settings",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-zinc-200 bg-white p-5 text-xs text-zinc-500">
        Loading Customer Experience settings...
      </div>
    );
  }

  return (
    <div className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400">
            <Sparkles className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Customer Experience (Phase 06)
            </h3>
            <p className="text-xs text-zinc-500">
              Configure QR ordering, group sessions, split bills, allergies, languages, and private complaints.
            </p>
          </div>
        </div>
        <Button type="button" onClick={save} isLoading={saving} size="sm">
          <Save className="mr-1.5 h-3.5 w-3.5" />
          Save Changes
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Default Customer Language
          </label>
          <select
            value={settings.defaultLanguage}
            onChange={(e) =>
              setSettings({
                ...settings,
                defaultLanguage: e.target.value as CustomerExperienceSettings["defaultLanguage"],
              })
            }
            className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="en">English (LTR)</option>
            <option value="roman">Roman Urdu (LTR)</option>
            <option value="ur">Urdu (RTL)</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Max Group Participants
          </label>
          <input
            type="number"
            min={2}
            max={50}
            value={settings.maxGroupParticipants}
            onChange={(e) =>
              setSettings({
                ...settings,
                maxGroupParticipants: Number(e.target.value) || 12,
              })
            }
            className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
          Welcome Message
        </label>
        <input
          type="text"
          maxLength={200}
          value={settings.welcomeMessage}
          onChange={(e) =>
            setSettings({ ...settings, welcomeMessage: e.target.value })
          }
          className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {TOGGLES.map(({ key, label, hint }) => (
          <label
            key={key}
            className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 hover:border-amber-200 dark:border-zinc-800 dark:bg-zinc-800/40"
          >
            <div>
              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {label}
              </p>
              <p className="text-[11px] text-zinc-500">{hint}</p>
            </div>
            <input
              type="checkbox"
              checked={Boolean(settings[key])}
              onChange={(e) =>
                setSettings({ ...settings, [key]: e.target.checked })
              }
              className="mt-0.5 h-4 w-4 accent-amber-600"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
