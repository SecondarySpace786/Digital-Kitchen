"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Users } from "lucide-react";
import { AnimatedList } from "@/components/motion/AnimatedList";
import { useLiveData } from "@/components/realtime/hooks";
import { useToast } from "@/components/ui/ToastProvider";
import { VisitRow } from "@/features/floor-map/VisitRow";
import { alertLevel } from "@/lib/alert-thresholds";
import { TOPICS } from "@/lib/realtime/topics";
import type { VisitOverview } from "@/services/visit.service";

export const VISIT_FIELD = "rounded-xl border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800";

/** Seated tables: who is visiting, their combined bill, waiting times and table moves. */
export function TableVisits({ currency }: { currency: string }) {
  const { toast } = useToast();
  const [overview, setOverview] = useState<VisitOverview | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(
    () =>
      fetch("/api/visits", { cache: "no-store" }).then(async (res) => {
        if (res.ok) setOverview(await res.json());
      }),
    []
  );
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [load]);
  const refresh = useLiveData(TOPICS.floor, load);

  const send = async (body: object, done: string) => {
    const res = await fetch("/api/visits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      toast({ variant: "success", title: done });
    } else {
      const json = await res.json();
      toast({ variant: "error", title: "Could not update table", description: json?.error?.message });
    }
    await refresh();
  };

  if (!overview) return null;
  const free = overview.tables.filter((table) => !table.activeSessionId);
  const cleaning = overview.tables.flatMap((table) => {
    const level = alertLevel(table.cleaningSince, overview.settings.alertThresholds.cleaning, now);
    return level ? [{ number: table.number, ...level }] : [];
  });

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
          <Users className="h-4 w-4 text-amber-600" />
          Table Visits ({overview.visits.length})
        </h2>
        <select
          className={VISIT_FIELD}
          aria-label="Start a visit"
          value=""
          onChange={(e) => void send({ action: "open", tableId: e.target.value }, "Table started")}
        >
          <option value="" disabled>
            Start a table…
          </option>
          {free.map((table) => (
            <option key={table.id} value={table.id}>
              Table {table.number}
            </option>
          ))}
        </select>
      </div>

      {cleaning.map((table) => (
        <p
          key={table.number}
          className={`mt-2 text-xs font-semibold ${table.critical ? "text-rose-600" : "text-amber-700"}`}
        >
          Table {table.number} has waited {table.waited} min for cleaning
        </p>
      ))}

      {overview.visits.length === 0 ? (
        <p className="mt-4 text-xs text-zinc-500">No tables are seated right now.</p>
      ) : (
        <AnimatedList className="mt-3 divide-y divide-zinc-100">
          {overview.visits.map((visit) => (
            <VisitRow key={visit.id} visit={visit} overview={overview} currency={currency} now={now} send={send} />
          ))}
        </AnimatedList>
      )}
    </div>
  );
}
