"use client";

import React from "react";
import { useLiveRouterRefresh } from "@/components/realtime/hooks";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import type { Topic } from "@/lib/realtime/topics";

/** Keeps a server-rendered page current and offers a manual refresh. */
export function LiveRefreshBar({ topics, label }: { topics: Topic[]; label?: string }) {
  const { refresh, refreshing } = useLiveRouterRefresh(topics);
  return (
    <div className="flex justify-end">
      <RefreshButton onRefresh={refresh} busy={refreshing} label={label} />
    </div>
  );
}
