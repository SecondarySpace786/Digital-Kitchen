"use client";

import React, { useState } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { useKept } from "@/features/delivery/hub/parts";
import { Pager } from "@/features/complaints/parts";
import type { Drill } from "@/lib/analytics/sheet";
import type { Records } from "@/services/analytics/records.service";
import { Loading, Problem, useAnalytics } from "./shared";
import { TableView } from "./SheetView";

/** The records behind a figure. The sums cover the whole list, so they match the figure that was clicked. */
export function RecordsSheet({ drill, title, period, onClose }: { drill: Drill; title?: string; period: Record<string, string>; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const size = 50;
  const { data, error, refresh } = useAnalytics<Records>("records", { ...period, ...drill.params, list: drill.list, skip: String((page - 1) * size) });
  const kept = useKept(data);
  return (
    <BottomSheet wide eyebrow="Records" title={title && kept && title !== kept.title ? `${kept.title}: ${title}` : (kept?.title ?? title ?? "Records")} onClose={onClose}>
      {!kept ? (error ? <Problem text={error} retry={refresh} /> : <Loading />) : (
        <div className="space-y-2">
          <p className="text-xs text-zinc-600">{kept.count === 1 ? "1 record" : `${kept.count.toLocaleString("en-US")} records`}{kept.note ? `. ${kept.note}` : ""}</p>
          <TableView key={page} currency={kept.currency} table={{ id: "records", title: kept.title, columns: kept.columns, rows: kept.rows, total: kept.total, empty: "There are no records for this figure." }} />
          <Pager page={page} size={size} total={kept.count} onPage={setPage} />
        </div>
      )}
    </BottomSheet>
  );
}
