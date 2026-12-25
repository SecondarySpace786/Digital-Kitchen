"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Archive, RefreshCw, Shield } from "lucide-react";
import { useLiveData } from "@/components/realtime/hooks";
import { Button } from "@/components/ui/Button";
import type { Topic } from "@/lib/realtime/topics";
import { requestJson } from "./backup/api";
import { ExportSection } from "./backup/ExportSection";
import { HistorySection } from "./backup/HistorySection";
import { Notice } from "./backup/parts";
import { ProgressPanel, type Operation } from "./backup/ProgressPanel";
import { ReinviteSection, type RestoredStaff } from "./backup/ReinviteSection";
import { RestoreSection, type RestoreSource } from "./backup/RestoreSection";
import { ScheduleSection } from "./backup/ScheduleSection";
import { SnapshotSection } from "./backup/SnapshotSection";
import type { Overview, RunOperation } from "./backup/types";

const TOPICS: Topic[] = ["StaffActivityLog", "User", "Restaurant"];

export function DataBackupPanel() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [staff, setStaff] = useState<RestoredStaff[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [source, setSource] = useState<RestoreSource>(null);

  const load = useCallback(async () => {
    try {
      const [next, reinvites] = await Promise.all([
        requestJson<Overview>(""),
        requestJson<{ staff: RestoredStaff[] }>("/reinvite"),
      ]);
      setOverview(next);
      setStaff(reinvites.staff);
      setError(null);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  const refresh = useLiveData(TOPICS, load);

  const run: RunOperation = async (title, work) => {
    setOperation({ title, progress: null, error: null, done: null });
    try {
      const done = await work((progress) => setOperation((o) => o && { ...o, progress }));
      setOperation((o) => o && { ...o, done });
    } catch (failure) {
      setOperation((o) => o && { ...o, error: (failure as Error).message });
    }
    await refresh();
  };

  const openRestore = (backup: Parameters<React.ComponentProps<typeof HistorySection>["onRestore"]>[0]) => {
    setSource({ backup });
    const section = document.getElementById("backup-restore")?.closest("details");
    if (section) {
      section.open = true;
      section.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
            <Archive className="h-4 w-4 text-amber-600" />
            Data Backup &amp; Restore
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Back up your restaurant&apos;s records and images, restore them, or move them to another owner account.
            Passwords and API keys are never included.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" isLoading={loading} onClick={() => void refresh()}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
          <Shield className="h-5 w-5 shrink-0 text-emerald-500" />
        </div>
      </div>

      {error && (
        <div className="mt-4">
          <Notice tone="warning">{error}</Notice>
        </div>
      )}

      {overview && (
        <div className="mt-4 space-y-2.5">
          {!overview.storage.kind && (
            <Notice tone="error">
              Backup storage is not configured on this deployment, so backups cannot be saved. Add the Cloudinary variables.
            </Notice>
          )}
          <SnapshotSection overview={overview} />
          <ExportSection run={run} canStore={Boolean(overview.storage.kind)} />
          <RestoreSection run={run} source={source} onSource={setSource} />
          <HistorySection history={overview.history} onRestore={openRestore} onChanged={() => void refresh()} />
          <ScheduleSection initial={overview.schedule} run={run} onSaved={() => void refresh()} />
          <ReinviteSection staff={staff} onDone={() => void refresh()} />
        </div>
      )}

      {operation && <ProgressPanel operation={operation} onClose={() => setOperation(null)} />}
    </section>
  );
}
