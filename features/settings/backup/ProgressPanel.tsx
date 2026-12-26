"use client";

import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import { exitMotion } from "@/components/motion/exitMotion";
import React from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { saveBlob, type ProgressState } from "./api";
import { Notice } from "./parts";

export interface Operation {
  title: string;
  progress: ProgressState | null;
  error: string | null;
  done: React.ReactNode | null;
}

/** Shows only what the server reports: the current step and its real record counts. */
export function ProgressPanel({ operation, onClose }: { operation: Operation; onClose: () => void }) {
  const { title, progress, error, done } = operation;
  const running = !error && !done;
  const percent = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;

  const downloadReport = () =>
    saveBlob(
      new Blob([JSON.stringify({ operation: title, step: progress, error, at: new Date().toISOString() }, null, 2)]),
      "backup-error-report.json"
    );

  return (
    <div ref={exitMotion} className="motion-overlay fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
        <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
          {running && <Loader2 className="h-4 w-4 animate-spin text-amber-600" />}
          {title}
        </h3>

        {running && (
          <div className="mt-4" aria-live="polite">
            <p className="text-xs font-medium text-zinc-700">{progress?.label ?? "Starting…"}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100">
              <div className="h-full rounded-full bg-amber-600 transition-[width] duration-300" style={{ width: `${percent}%` }} />
            </div>
            {progress && (
              <p className="mt-1 text-[11px] text-zinc-500">
                {percent}% of this step · <AnimatedCounter value={progress.done} /> of {progress.total} done · {progress.total - progress.done} remaining
              </p>
            )}
            <p className="mt-3 text-[11px] text-zinc-500">Keep this page open until it finishes.</p>
          </div>
        )}

        {error && (
          <div className="mt-4 space-y-3">
            <Notice tone="error">{error}</Notice>
            <Button size="sm" variant="outline" onClick={downloadReport}>
              <Download className="h-3.5 w-3.5" /> Error report
            </Button>
          </div>
        )}

        {done && <div className="mt-4 space-y-3">{done}</div>}

        {!running && (
          <div className="mt-4 flex justify-end">
            <Button size="sm" onClick={onClose}>Close</Button>
          </div>
        )}
      </div>
    </div>
  );
}
