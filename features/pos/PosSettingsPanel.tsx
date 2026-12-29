"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/ui/ToastProvider";
import type { PosSettingsInput } from "@/lib/validations/pos";
import type { PosData } from "@/services/pos/catalog.service";
import { PosSettingsForm } from "./PosSettingsForm";

/** The Point of Sale settings, on the Settings page. */
export function PosSettingsPanel() {
  const { toast } = useToast();
  const [data, setData] = useState<PosData | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/pos", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setData(await res.json());
    setFailed(!res?.ok);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once from the server
    void load();
  }, [load]);

  const save = async (settings: PosSettingsInput) => {
    setBusy(true);
    const res = await fetch("/api/pos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_settings", settings }),
    }).catch(() => null);
    const reply = await res?.json().catch(() => null);
    toast(res?.ok
      ? { variant: "success", title: "Settings saved" }
      : { variant: "error", title: "Could not save", description: reply?.error?.message });
    setBusy(false);
  };

  if (failed) return <p className="rounded-2xl border border-zinc-200 bg-white p-6 text-xs text-zinc-600">Point of Sale settings could not be loaded.</p>;
  if (!data) return <div className="skeleton h-64 rounded-2xl" />;
  return (
    <PosSettingsForm data={data} busy={busy} onSave={(settings) => void save(settings)} frame={(fields, action) => (
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
        <h3 className="text-sm font-bold text-zinc-900">POS settings</h3>
        <p className="mb-4 text-xs text-zinc-500">Used by every Point of Sale screen. Tax and service charge are under Payments &amp; Receipts.</p>
        {fields}
        <div className="mt-4 flex justify-end">{action}</div>
      </section>
    )} />
  );
}
