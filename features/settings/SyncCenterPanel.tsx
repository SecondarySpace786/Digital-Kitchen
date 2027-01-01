"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Monitor, RefreshCw, Smartphone, Trash2, Wifi } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import {
  clearSyncedOfflineRecords,
  listOfflineRecords,
  type OfflineRecord,
} from "@/lib/offline/store";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function SyncCenterPanel() {
  const { toast } = useToast();
  const [records, setRecords] = useState<OfflineRecord[]>([]);
  const [online, setOnline] = useState(true);
  const [standalone, setStandalone] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const load = useCallback(async () => {
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    if (typeof window !== "undefined") {
      setStandalone(
        window.matchMedia?.("(display-mode: standalone)").matches ||
          Boolean((window.navigator as { standalone?: boolean }).standalone)
      );
    }
    const rows = await listOfflineRecords({});
    setRecords(rows);
  }, []);

  useEffect(() => {
    void load();
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, [load]);

  const handleInstall = async () => {
    if (!installPrompt) {
      toast({
        variant: "info",
        title: "Install via browser menu",
        description: "On iPhone/iPad tap Share → Add to Home Screen. On desktop Chrome/Edge use the address-bar install icon.",
      });
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPrompt(null);
      setStandalone(true);
      toast({ variant: "success", title: "TableOS installed successfully" });
    }
  };

  const handleClearSynced = async () => {
    const firstRestaurantId = records.find((r) => r.status === "SYNCED")?.restaurantId;
    if (!firstRestaurantId) return;
    const removed = await clearSyncedOfflineRecords(firstRestaurantId);
    toast({ variant: "success", title: `Cleared ${removed} completed local record(s)` });
    await load();
  };

  const pending = records.filter((r) => r.status === "PENDING_SYNC" || r.status === "SAVED_LOCAL").length;
  const failed = records.filter((r) => r.status === "SYNC_FAILED" || r.status === "REQUIRES_REVIEW").length;
  const synced = records.filter((r) => r.status === "SYNCED").length;

  return (
    <div className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
            <Wifi className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Sync Center &amp; App Install (PWA)
            </h3>
            <p className="text-xs text-zinc-500">
              Monitor offline drafts, IndexedDB queue status, and install TableOS on mobile or desktop.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh
          </Button>
          {synced > 0 && (
            <Button variant="outline" size="sm" onClick={() => void handleClearSynced()}>
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Clear Synced
            </Button>
          )}
        </div>
      </div>

      {/* Overview Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-800/40">
          <p className="text-zinc-500">Connection</p>
          <p className="mt-0.5 font-bold">{online ? "Online" : "Offline"}</p>
        </div>
        <div className="rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-800/40">
          <p className="text-zinc-500">Pending Local</p>
          <p className="mt-0.5 font-bold text-amber-600">{pending}</p>
        </div>
        <div className="rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-800/40">
          <p className="text-zinc-500">Needs Review</p>
          <p className="mt-0.5 font-bold text-rose-600">{failed}</p>
        </div>
        <div className="rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 text-xs dark:border-zinc-800 dark:bg-zinc-800/40">
          <p className="text-zinc-500">Synced</p>
          <p className="mt-0.5 font-bold text-emerald-600">{synced}</p>
        </div>
      </div>

      {/* Install Card */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
        <div className="space-y-1 text-xs">
          <p className="flex items-center gap-1.5 font-bold text-zinc-900 dark:text-zinc-100">
            <Smartphone className="h-4 w-4 text-amber-600" />
            <Monitor className="h-4 w-4 text-amber-600" />
            Install TableOS App
          </p>
          <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
            {standalone
              ? "TableOS is already running as an installed app on this device."
              : "Install for standalone fullscreen access on Android, iPhone/iPad, Windows, or macOS."}
          </p>
        </div>
        {!standalone && (
          <Button size="sm" onClick={() => void handleInstall()}>
            <Download className="mr-1.5 h-3.5 w-3.5" />
            {installPrompt ? "Install App" : "How to Install"}
          </Button>
        )}
      </div>

      {/* Queue List */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
          Device Offline Queue ({records.length})
        </p>
        {records.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-200 p-4 text-center text-xs text-zinc-500 dark:border-zinc-800">
            No pending local operations on this device.
          </p>
        ) : (
          <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {records.slice(0, 15).map((r) => (
              <div key={r.operationId} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <div>
                  <p className="font-mono font-semibold">{r.permanentOrderNumber ?? r.localReference}</p>
                  <p className="text-[10px] text-zinc-500">{r.type.replace(/_/g, " ")}</p>
                </div>
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold dark:bg-zinc-800">
                  {r.status.replace(/_/g, " ")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
