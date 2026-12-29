"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Flag, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TimeAgo } from "@/components/ui/TimeAgo";
import { useToast } from "@/components/ui/ToastProvider";
import { COMPLAINT_STATUSES, type ComplaintStatus } from "@/lib/cx/settings";
import { useLiveData } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";

interface ComplaintRow {
  id: string;
  tableNumber: string;
  zone: string;
  reference: string;
  category: string;
  status: ComplaintStatus;
  description: string;
  resolutionNote: string;
  handledByName: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

const STATUS_STYLE: Record<ComplaintStatus, string> = {
  SUBMITTED: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300",
  ACKNOWLEDGED: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300",
  IN_PROGRESS: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300",
  RESOLVED: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300",
  CLOSED: "bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300",
};

export function ComplaintsManagerPanel() {
  const { toast } = useToast();
  const [complaints, setComplaints] = useState<ComplaintRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch("/api/cx/complaints", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setComplaints(data.complaints ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useLiveData(TOPICS.floor, load);

  const updateStatus = async (id: string, status: ComplaintStatus) => {
    const res = await fetch("/api/cx/complaints", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status, resolutionNote: notes[id] }),
    });
    if (!res.ok) {
      toast({ variant: "error", title: "Could not update complaint" });
      return;
    }
    toast({ variant: "success", title: `Complaint marked ${status.replace("_", " ")}` });
    await load();
  };

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">
            <Flag className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Private Complaints Queue
            </h3>
            <p className="text-xs text-zinc-500">
              Manage confidential guest issues separately from public reviews.
            </p>
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {loading ? (
        <p className="text-xs text-zinc-500">Loading complaints...</p>
      ) : complaints.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-200 p-8 text-center text-xs text-zinc-500 dark:border-zinc-800">
          <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-500" />
          No private complaints reported yet.
        </div>
      ) : (
        <div className="space-y-3">
          {complaints.map((c) => (
            <div
              key={c.id}
              className="space-y-2.5 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {c.reference}
                  </span>
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                    Table {c.tableNumber} · {c.zone}
                  </span>
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                    {c.category}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-zinc-500">
                    <TimeAgo date={c.createdAt} />
                  </span>
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[10px] font-bold",
                      STATUS_STYLE[c.status]
                    )}
                  >
                    {c.status.replace("_", " ")}
                  </span>
                </div>
              </div>

              <p className="text-sm text-zinc-700 dark:text-zinc-300">{c.description}</p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={notes[c.id] ?? c.resolutionNote}
                  onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })}
                  placeholder="Add resolution note..."
                  className="h-8 flex-1 min-w-48 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800"
                />
                {COMPLAINT_STATUSES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void updateStatus(c.id, s)}
                    className={cn(
                      "cursor-pointer rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors",
                      c.status === s
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
                    )}
                  >
                    {s.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
