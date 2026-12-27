"use client";

import React, { useEffect, useState } from "react";
import { QrCode } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { ALERT_LABELS, type AlertKind, type AlertThresholds } from "@/lib/alert-thresholds";

interface VisitSettings {
  mode: "OPEN" | "CODE" | "STAFF";
  sharedTableOrders: boolean;
  alertThresholds: AlertThresholds;
}

const MODES = [
  {
    id: "STAFF",
    title: "Staff activation",
    text: "Most secure for new tables: ordering opens only after staff start the table.",
  },
  {
    id: "CODE",
    title: "Joining code",
    text: "Secure: each guest types the 4-digit code shown to staff for this visit.",
  },
  {
    id: "OPEN",
    title: "Direct ordering",
    text: "Easiest: anyone with the QR link can order. Staff approve every order, but a saved link still works.",
  },
] as const;

export function TableSessionSettings() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<VisitSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void fetch("/api/visits?settings", { cache: "no-store" }).then(async (res) => {
      if (res.ok) setSettings(await res.json());
    });
  }, []);

  if (!settings) return null;

  const setLimit = (kind: AlertKind, level: "warning" | "critical", value: number) =>
    setSettings({
      ...settings,
      alertThresholds: {
        ...settings.alertThresholds,
        [kind]: { ...settings.alertThresholds[kind], [level]: value },
      },
    });

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const res = await fetch("/api/visits", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    setSaving(false);
    toast(res.ok ? { variant: "success", title: "Saved" } : { variant: "error", title: "Could not save" });
  };

  return (
    <form onSubmit={save} className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs">
      <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
        <QrCode className="h-4 w-4 text-amber-600" />
        Table Sessions &amp; QR Security
      </h2>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {MODES.map((mode) => (
          <label
            key={mode.id}
            className={`cursor-pointer rounded-xl border p-3 text-xs ${
              settings.mode === mode.id ? "border-amber-600 bg-amber-50/70" : "border-zinc-200 bg-white"
            }`}
          >
            <span className="flex items-center gap-2 font-bold text-zinc-900">
              <input
                type="radio"
                name="mode"
                checked={settings.mode === mode.id}
                onChange={() => setSettings({ ...settings, mode: mode.id })}
              />
              {mode.title}
            </span>
            <span className="mt-1 block text-zinc-500">{mode.text}</span>
          </label>
        ))}
      </div>

      <label className="mt-3 flex items-start gap-2 text-xs text-zinc-700">
        <input
          type="checkbox"
          checked={settings.sharedTableOrders}
          onChange={(e) => setSettings({ ...settings, sharedTableOrders: e.target.checked })}
        />
        Shared ordering: guests at a table can see and pay each other&apos;s orders.
      </label>

      <fieldset className="mt-4">
        <legend className="text-xs font-bold text-zinc-800">Waiting alerts (minutes: warning, critical)</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {(Object.keys(ALERT_LABELS) as AlertKind[]).map((kind) => (
            <div key={kind} className="flex items-center justify-between gap-2 text-xs text-zinc-700">
              {ALERT_LABELS[kind]}
              <span className="flex gap-1">
                {(["warning", "critical"] as const).map((level) => (
                  <input
                    key={level}
                    type="number"
                    min={1}
                    aria-label={`${ALERT_LABELS[kind]} ${level}`}
                    value={settings.alertThresholds[kind][level]}
                    onChange={(e) => setLimit(kind, level, Number(e.target.value))}
                    className="w-16 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-800"
                  />
                ))}
              </span>
            </div>
          ))}
        </div>
      </fieldset>

      <Button type="submit" size="sm" className="mt-4" isLoading={saving}>
        Save table settings
      </Button>
    </form>
  );
}
