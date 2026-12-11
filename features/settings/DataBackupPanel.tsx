"use client";

import React, { useCallback, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Shield,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn } from "@/lib/utils";

interface BackupCounts {
  tables: number;
  kitchenStations: number;
  menuCategories: number;
  menuItems: number;
  comboDeals: number;
  orders: number;
  payments: number;
  customers: number;
  reviews: number;
}

const COUNT_LABELS: Array<{ key: keyof BackupCounts; label: string }> = [
  { key: "tables", label: "Tables" },
  { key: "kitchenStations", label: "Kitchen Stations" },
  { key: "menuCategories", label: "Menu Categories" },
  { key: "menuItems", label: "Menu Items" },
  { key: "comboDeals", label: "Combo Deals" },
  { key: "orders", label: "Orders" },
  { key: "payments", label: "Payments" },
  { key: "customers", label: "Customers" },
  { key: "reviews", label: "Reviews" },
];

export function DataBackupPanel() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [counts, setCounts] = useState<BackupCounts | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [downloading, setDownloading] = useState<"json" | "csv" | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<{
    restoredStations: number;
    restoredTables: number;
    restoredCategories: number;
  } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  const loadPreview = useCallback(async () => {
    setPreviewLoading(true);
    try {
      const res = await fetch("/api/restaurant/backup?preview=true");
      const payload = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not load backup summary",
          description: payload?.error?.message ?? "Please try again.",
        });
        return;
      }
      setCounts(payload.counts as BackupCounts);
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Could not reach the backup API.",
      });
    } finally {
      setPreviewLoading(false);
    }
  }, [toast]);

  const handleDownload = async (format: "json" | "csv") => {
    setDownloading(format);
    try {
      const res = await fetch(`/api/restaurant/backup?format=${format}`);
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        toast({
          variant: "error",
          title: "Download failed",
          description: payload?.error?.message ?? "Please try again.",
        });
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const filenameMatch = disposition.match(/filename="([^"]+)"/);
      const filename =
        filenameMatch?.[1] ??
        `tableos-backup-${Date.now()}.${format}`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);

      toast({
        variant: "success",
        title: "Download started!",
        description: `${filename} is ready.`,
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Could not download backup file.",
      });
    } finally {
      setDownloading(null);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.endsWith(".json")) {
      toast({
        variant: "error",
        title: "Invalid file type",
        description: "Please upload a TableOS .json backup file.",
      });
      return;
    }
    setPendingFile(file);
    setConfirmRestore(true);
    setRestoreResult(null);
    setRestoreError(null);
    // Reset input so user can re-select same file
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleRestore = async () => {
    if (!pendingFile) return;
    setRestoring(true);
    setRestoreError(null);
    setConfirmRestore(false);

    try {
      const text = await pendingFile.text();
      const json = JSON.parse(text);
      const res = await fetch("/api/restaurant/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(json),
      });
      const payload = await res.json();
      if (!res.ok) {
        setRestoreError(
          payload?.error?.message ?? "Restore failed. Please check the file format."
        );
        return;
      }
      setRestoreResult({
        restoredStations: payload.restoredStations,
        restoredTables: payload.restoredTables,
        restoredCategories: payload.restoredCategories,
      });
      setCounts(null); // reset preview so it reloads fresh
      toast({
        variant: "success",
        title: "Restore complete!",
        description: `${payload.restoredTables} tables, ${payload.restoredStations} stations, ${payload.restoredCategories} categories restored.`,
      });
    } catch {
      setRestoreError(
        "Could not parse or restore the backup file. Make sure it is a valid TableOS JSON export."
      );
    } finally {
      setRestoring(false);
      setPendingFile(null);
    }
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
            <Archive className="h-4 w-4 text-amber-600" />
            Data Backup &amp; Restore
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Export a full snapshot of your restaurant data (menu, tables, orders,
            customers, etc.) to JSON or download orders as a CSV for accounting.
            Restore settings, stations, tables, and categories from a previous
            backup.
          </p>
        </div>
        <Shield className="h-5 w-5 shrink-0 text-emerald-500" />
      </div>

      {/* Backup Summary Preview */}
      <div className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-zinc-700">
            {counts ? "Workspace Snapshot" : "Preview before exporting"}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void loadPreview()}
            isLoading={previewLoading}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {counts ? "Refresh" : "Load Summary"}
          </Button>
        </div>

        {counts ? (
          <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-3">
            {COUNT_LABELS.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between text-xs">
                <span className="text-zinc-500">{label}</span>
                <span className="font-bold text-zinc-900">{counts[key]}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-xs text-zinc-400">
            Click &ldquo;Load Summary&rdquo; to preview what will be exported.
          </p>
        )}
      </div>

      {/* Export Buttons */}
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <Button
          variant="primary"
          className="w-full h-10 justify-center gap-2 px-3 sm:px-4 text-xs sm:text-sm"
          isLoading={downloading === "json"}
          onClick={() => void handleDownload("json")}
        >
          <Download className="h-4 w-4 shrink-0" />
          Export Full Backup (.json)
        </Button>
        <Button
          variant="outline"
          className="w-full h-10 justify-center gap-2 px-3 sm:px-4 text-xs sm:text-sm"
          isLoading={downloading === "csv"}
          onClick={() => void handleDownload("csv")}
        >
          <FileSpreadsheet className="h-4 w-4 shrink-0" />
          Export Orders (.csv)
        </Button>
      </div>

      {/* Restore Section */}
      <div className="mt-5 border-t border-zinc-200 pt-5">
        <h3 className="mb-1 text-xs font-bold text-zinc-800">Restore from Backup</h3>
        <p className="text-[11px] text-zinc-500">
          Upload a previously exported <code className="font-mono">.json</code> file.
          This will <strong>merge / upsert</strong> restaurant settings, kitchen
          stations, tables, and menu categories — it will{" "}
          <strong>not delete</strong> existing orders or payments.
        </p>

        {restoreResult && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <p className="font-semibold text-emerald-900">Restore successful!</p>
              <p className="mt-0.5 text-emerald-800">
                {restoreResult.restoredTables} tables ·{" "}
                {restoreResult.restoredStations} stations ·{" "}
                {restoreResult.restoredCategories} categories restored.
              </p>
            </div>
          </div>
        )}

        {restoreError && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs">
            <X className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold text-rose-900">Restore failed</p>
              <p className="mt-0.5 text-rose-800">{restoreError}</p>
            </div>
          </div>
        )}

        <div className="mt-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={handleFileSelect}
          />
          <Button
            variant="outline"
            className="w-full h-10 justify-center gap-2 px-4"
            isLoading={restoring}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            Upload Backup File (.json)
          </Button>
        </div>
      </div>

      {/* Confirm Restore Dialog */}
      {confirmRestore && pendingFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100">
                <AlertTriangle className="h-5 w-5 text-amber-700" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-zinc-900">
                  Confirm Restore
                </h3>
                <p className="text-[11px] text-zinc-500">
                  This will merge data from the backup file.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs">
              <p className="font-medium text-zinc-800">File: {pendingFile.name}</p>
              <p className="mt-1 text-zinc-500">
                Size: {(pendingFile.size / 1024).toFixed(1)} KB
              </p>
            </div>

            <p className="mt-3 text-[11px] text-zinc-500">
              Existing orders and payments will NOT be affected. Settings,
              stations, tables and categories will be upserted (created or
              updated).
            </p>

            <div className="mt-4 flex gap-2">
              <Button
                variant="outline"
                className={cn("flex-1")}
                onClick={() => {
                  setConfirmRestore(false);
                  setPendingFile(null);
                }}
              >
                Cancel
              </Button>
              <Button
                className="flex-1"
                onClick={() => void handleRestore()}
              >
                Restore Now
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
