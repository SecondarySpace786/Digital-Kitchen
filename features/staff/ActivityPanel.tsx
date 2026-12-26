"use client";

import { useState } from "react";
import { useLiveData } from "@/components/realtime/hooks";
import { TOPICS } from "@/lib/realtime/topics";
import { formatRelativeTime } from "@/lib/utils";

interface Entry {
  id: string;
  action: string;
  createdAt: string;
  user: { name: string } | null;
}

export function ActivityPanel() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const load = async () => {
    const res = await fetch("/api/restaurant/audit-logs", { cache: "no-store" });
    if (res.ok) setEntries((await res.json()).logs);
  };
  const refresh = useLiveData(TOPICS.audit, load);
  useState(() => {
    if (typeof window !== "undefined") void refresh();
  });

  if (!entries) return <div className="h-32 animate-pulse rounded-xl border border-zinc-200 bg-white" />;
  if (!entries.length) return <p className="text-sm text-zinc-500">No activity recorded yet.</p>;

  return (
    <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5 text-sm">
          <span className="text-zinc-800">
            <strong>{entry.user?.name ?? "Former staff"}</strong> {entry.action}
          </span>
          <span className="text-zinc-500">{formatRelativeTime(entry.createdAt)}</span>
        </li>
      ))}
    </ul>
  );
}
