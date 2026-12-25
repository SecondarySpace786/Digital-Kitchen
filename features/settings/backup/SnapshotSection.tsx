import React from "react";
import { Database } from "lucide-react";
import { formatBytes, formatDate } from "./api";
import { Notice, Section } from "./parts";
import type { Overview } from "./types";

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="text-zinc-500">{label}</span>
      <span className="font-bold text-zinc-900 tabular-nums">{value}</span>
    </div>
  );
}

const grid = "grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3";

export function SnapshotSection({ overview }: { overview: Overview }) {
  const { storage, groups } = overview;
  return (
    <Section title="Workspace Snapshot" icon={<Database className="h-4 w-4" />} defaultOpen>
      <div className={grid}>
        <Stat label="Database records" value={storage.records} />
        <Stat label="Images & files" value={storage.images} />
        <Stat label="Estimated backup size" value={formatBytes(storage.estimatedBytes)} />
        <Stat label="Last successful backup" value={formatDate(storage.lastBackup)} />
        <Stat label="Last successful restore" value={formatDate(storage.lastRestore)} />
        <Stat label="Next scheduled backup" value={storage.nextBackup ? formatDate(storage.nextBackup) : "Off"} />
      </div>
      {storage.lastFailure && (
        <div className="mt-3">
          <Notice tone="error">The latest automatic backup failed on {formatDate(storage.lastFailure)}.</Notice>
        </div>
      )}
      <div className="mt-4 space-y-1.5">
        {groups.map((group) => (
          <details key={group.title} className="rounded-lg border border-zinc-200 bg-white px-3 py-2">
            <summary className="cursor-pointer text-xs font-semibold text-zinc-700">
              {group.title}
              <span className="ml-2 font-normal text-zinc-500">
                {group.items.reduce((sum, item) => sum + item.count, 0)} records
              </span>
            </summary>
            <div className={`mt-2 ${grid}`}>
              {group.items.map((item) => (
                <Stat key={item.label} label={item.label} value={item.count} />
              ))}
            </div>
          </details>
        ))}
      </div>
    </Section>
  );
}
