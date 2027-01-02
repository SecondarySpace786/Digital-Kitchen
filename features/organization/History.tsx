"use client";

import React from "react";
import { label, PageShell, RecordTable } from "@/features/inventory/parts";
import type { historyResource } from "@/services/organization/history.service";
import { at, useOffice, type Read } from "./shared";

type Data = Read<typeof historyResource>;

export function HistoryScreen() {
  const { data, error, stale, refresh } = useOffice<Data>("history");
  return (
    <PageShell title="Head Office History" description="Who changed what, in which branch. Entries cannot be edited or removed." onRefresh={refresh} error={data ? null : error} stale={stale} loading={!data}>
      {data && <RecordTable name="Head office history" rows={data.rows} empty="Nothing was recorded yet."
        filters={[{ label: "Kind", value: (r) => label(r.kind) }, { label: "Branch", value: (r) => r.branch }, { label: "Person", value: (r) => r.by ?? "TableOS" }]}
        columns={[
          { header: "When", value: (r) => r.at.slice(0, 16).replace("T", " "), render: (r) => <span className="whitespace-nowrap">{at(r.at)}</span> },
          { header: "What", value: (r) => r.action, render: (r) => <><span className="font-medium text-zinc-900">{r.action}</span>{!!r.details && <details className="text-[11px] text-zinc-500"><summary className="cursor-pointer">Details</summary><pre className="max-w-md overflow-x-auto whitespace-pre-wrap break-words">{JSON.stringify(r.details, null, 1)}</pre></details>}</> },
          { header: "Kind", value: (r) => label(r.kind) }, { header: "Branch", value: (r) => r.branch }, { header: "By", value: (r) => r.by ?? "TableOS" },
        ]} />}
    </PageShell>
  );
}
