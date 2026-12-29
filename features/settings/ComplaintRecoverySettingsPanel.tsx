"use client";

import React, { useEffect, useState } from "react";
import { Save, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { DEFAULT_ESCALATION_CONFIG, type EscalationConfig } from "@/lib/cx/complaints";

export function ComplaintRecoverySettingsPanel() {
  const { toast } = useToast();
  const [settings, setSettings] = useState<EscalationConfig>(DEFAULT_ESCALATION_CONFIG);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/restaurant/complaint-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.settings) setSettings(data.settings);
      })
      .catch(() => undefined);
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/restaurant/complaint-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setSettings(data.settings);
      toast({ variant: "success", title: "Complaint & Recovery settings saved" });
    } catch (err) {
      toast({ variant: "error", title: err instanceof Error ? err.message : "Error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
            <ShieldAlert className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Complaints &amp; Service Recovery (Phase 06.5)
            </h3>
            <p className="text-xs text-zinc-500">
              Configure escalation timers, returning guest alerts, recurring thresholds, and compensation limits.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={() => void save()} isLoading={saving}>
          <Save className="mr-1.5 h-3.5 w-3.5" /> Save Changes
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ["supervisorMinutes", "Supervisor Escalation (min)"],
            ["managerMinutes", "Manager Escalation (min)"],
            ["ownerMinutes", "Owner Escalation (min)"],
            ["followUpExpiryDays", "Attention Expiry (days)"],
            ["recurringThreshold", "Recurring Dish Threshold"],
            ["compensationApprovalLimit", "Manager Approval Limit"],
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

      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            ["enabled", "Enable Escalation Rules"],
            ["recognitionEnabled", "Returning Customer Recognition"],
            ["kitchenInstructionsEnabled", "Kitchen Quality Instructions"],
            ["deliveryInstructionsEnabled", "Delivery Packaging Instructions"],
            ["bookingAlertsEnabled", "Booking Arrival Alerts"],
            ["posAlertsEnabled", "POS Service Attention Alerts"],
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
