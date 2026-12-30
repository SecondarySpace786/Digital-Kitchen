"use client";

import React, { useEffect, useState } from "react";
import { Save, Truck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";

interface SettingsState {
  autoAssignEnabled: boolean;
  maxSimultaneousDeliveries: number;
  acceptanceTimeoutSeconds: number;
  staleGpsMinutes: number;
  otpRequired: boolean;
  otpExpiryMinutes: number;
  scheduledDeliveryEnabled: boolean;
}

const DEFAULT_STATE: SettingsState = {
  autoAssignEnabled: false,
  maxSimultaneousDeliveries: 3,
  acceptanceTimeoutSeconds: 90,
  staleGpsMinutes: 5,
  otpRequired: false,
  otpExpiryMinutes: 15,
  scheduledDeliveryEnabled: true,
};

export function DeliveryOpsSettingsPanel() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<SettingsState>(DEFAULT_STATE);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/delivery/ops", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setSettings({
            autoAssignEnabled: Boolean(data.autoAssignEnabled),
            maxSimultaneousDeliveries: Number(data.maxSimultaneousDeliveries) || 3,
            acceptanceTimeoutSeconds: Number(data.acceptanceTimeoutSeconds) || 90,
            staleGpsMinutes: Number(data.staleGpsMinutes) || 5,
            otpRequired: Boolean(data.otpRequired),
            otpExpiryMinutes: Number(data.otpExpiryMinutes) || 15,
            scheduledDeliveryEnabled: Boolean(data.scheduledDeliveryEnabled),
          });
        }
      })
      .catch(() => undefined);
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/delivery/ops", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error("Failed to save");
      toast({ variant: "success", title: "Delivery operations settings saved" });
    } catch {
      toast({ variant: "error", title: "Could not save delivery settings" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
            <Truck className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Delivery Operations (Phase 08)
            </h3>
            <p className="text-xs text-zinc-500">
              Auto-assignment, GPS staleness detection, OTP delivery confirmation, and scheduled slots.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => void save()} isLoading={saving}>
          <Save className="mr-1.5 h-3.5 w-3.5" /> Save Changes
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            ["maxSimultaneousDeliveries", "Max Active per Rider"],
            ["acceptanceTimeoutSeconds", "Accept Timeout (sec)"],
            ["staleGpsMinutes", "Stale GPS Threshold (min)"],
            ["otpExpiryMinutes", "OTP Expiry (min)"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="space-y-1 text-xs">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">{label}</span>
            <input
              type="number"
              min={1}
              value={settings[key]}
              onChange={(e) => setSettings({ ...settings, [key]: Number(e.target.value) || 1 })}
              className="h-9 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs dark:border-zinc-700 dark:bg-zinc-800"
            />
          </label>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {(
          [
            ["autoAssignEnabled", "Automatic Rider Assignment"],
            ["otpRequired", "Require Delivery OTP"],
            ["scheduledDeliveryEnabled", "Allow Scheduled Delivery"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex cursor-pointer items-center justify-between rounded-xl border border-zinc-100 bg-zinc-50/70 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-800/40">
            <span className="font-medium text-zinc-800 dark:text-zinc-200">{label}</span>
            <input
              type="checkbox"
              checked={settings[key]}
              onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })}
              className="h-4 w-4 accent-amber-600"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
