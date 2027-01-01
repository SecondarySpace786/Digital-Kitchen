"use client";

import React, { useState, useSyncExternalStore } from "react";
import { Download, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { install, INSTALL_STEPS, installState, platformOf, watchInstall } from "@/lib/offline/app-install";

export function InstallCard() {
  const { toast } = useToast();
  const state = useSyncExternalStore(watchInstall, installState, () => "manual" as const);
  const [open, setOpen] = useState(false);
  const steps = open ? INSTALL_STEPS[platformOf(navigator.userAgent, navigator.maxTouchPoints)] : [];

  const start = async () => {
    if (state !== "ready") return setOpen((shown) => !shown);
    if (await install()) toast({ variant: "success", title: "TableOS is being installed" });
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><Smartphone className="h-4.5 w-4.5" aria-hidden /></span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-zinc-900">Install TableOS</h3>
            <p className="text-xs text-zinc-500">{state === "installed" ? "TableOS runs as an installed app on this device." : "Opens in its own window, with an icon on this device. You still sign in."}</p>
          </div>
        </div>
        {state !== "installed" && <Button size="sm" variant="outline" aria-expanded={state === "ready" ? undefined : open} leftIcon={<Download className="h-3.5 w-3.5" />} onClick={() => void start()}>{state === "ready" ? "Install app" : "How to install"}</Button>}
      </div>
      {open && state === "manual" && (
        <ol className="mt-4 list-decimal space-y-1 pl-5 text-xs text-zinc-700">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
      )}
    </section>
  );
}
