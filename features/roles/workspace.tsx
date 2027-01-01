"use client";

import { fetchOnce } from "@/lib/request-key";
import React, { useState, useSyncExternalStore } from "react";
import { Badge } from "@/components/ui/Badge";
import { AnimatedList } from "@/components/motion/AnimatedList";
import { DashboardCard } from "@/components/ui/DashboardCard";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { useToast } from "@/components/ui/ToastProvider";
import { useLiveRouterRefresh } from "@/components/realtime/hooks";
import type { Topic } from "@/lib/realtime/topics";
import { AttentionPanel } from "@/features/complaints/Attention";
import { cn } from "@/lib/utils";

/** Sends one staff action, reports the result and reloads the screen's data. */
export function useStaffAction(topics: Topic[]) {
  const { toast } = useToast();
  const { refresh } = useLiveRouterRefresh(topics);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const run = async (
    key: string,
    request: { url: string; method?: "POST" | "PATCH"; body: unknown; done: string }
  ) => {
    setBusyKey(key);
    try {
      const res = await fetchOnce(request.url, {
        method: request.method ?? "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request.body),
      });
      if (!res.ok) {
        const failure = await res.json().catch(() => null);
        toast({ variant: "error", title: failure?.error?.message ?? "That did not save. Try again." });
        return false;
      }
      toast({ variant: "success", title: request.done });
      await refresh();
      return true;
    } catch {
      toast({ variant: "error", title: "You appear to be offline. Try again." });
      return false;
    } finally {
      setBusyKey(null);
    }
  };

  return { run, busyKey, refresh };
}

const subscribeToClock = (tick: () => void) => {
  const timer = setInterval(tick, 30_000);
  return () => clearInterval(timer);
};
const currentMinute = () => Math.floor(Date.now() / 60_000);

/** Minutes since `since`; null until mounted, so server and client markup match. */
export function useMinutesSince(since: string) {
  const now = useSyncExternalStore(subscribeToClock, currentMinute, () => null);
  return now === null ? null : Math.max(0, now - Math.floor(Date.parse(since) / 60_000));
}

export type Urgency = "calm" | "ready" | "waiting" | "late";

const AGE_BADGES = {
  calm: "neutral",
  ready: "success",
  waiting: "warning",
  late: "danger",
} as const;

const CARD = "rounded-2xl border bg-white p-4 shadow-xs";

/** The title card every dashboard page opens with. */
export function PageHeader({
  title,
  description,
  onRefresh,
  children,
}: {
  title: string;
  description: string;
  onRefresh?: () => unknown;
  children?: React.ReactNode;
}) {
  return (
    <>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="min-w-0 flex-1">
        <h1 className="text-lg font-bold tracking-tight text-zinc-900 sm:text-xl">{title}</h1>
        <p className="mt-0.5 text-xs text-zinc-500">{description}</p>
      </div>
      <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
        {children}
        {onRefresh && <RefreshButton onRefresh={onRefresh} />}
      </div>
    </div>
    <AttentionPanel />
    </>
  );
}

export function StatGrid({ stats }: { stats: { label: string; value: string | number }[] }) {
  return (
    <div className={cn("motion-stagger grid grid-cols-2 gap-4", stats.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4")}>
      {stats.map((stat) => (
        <DashboardCard key={stat.label} title={stat.label} value={stat.value} />
      ))}
    </div>
  );
}

/** One piece of work, with how long it has waited and its action. */
export function TaskCard({
  title,
  detail,
  since,
  lateAfter,
  urgency = "waiting",
  children,
}: {
  title: React.ReactNode;
  detail?: React.ReactNode;
  since?: string;
  lateAfter?: number;
  urgency?: Urgency;
  children?: React.ReactNode;
}) {
  const minutes = useMinutesSince(since ?? "");
  const age = since && minutes !== null && Number.isFinite(minutes) ? minutes : null;
  const late = lateAfter !== undefined && age !== null && age >= lateAfter;

  return (
    <li className={cn(CARD, "flex flex-col gap-3 text-xs", late ? "motion-late border-rose-200" : "border-zinc-200")}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-bold text-zinc-900">{title}</h3>
        {age !== null && <Badge variant={AGE_BADGES[late ? "late" : urgency]}>{age} min</Badge>}
      </div>
      {detail && <div className="flex-1 text-zinc-600">{detail}</div>}
      {children && <div className="flex flex-wrap gap-2 border-t border-zinc-100 pt-3">{children}</div>}
    </li>
  );
}

export const CARD_GRID = "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3";

export function Section({
  title,
  count,
  empty,
  action,
  layout = CARD_GRID,
  children,
}: {
  title: string;
  count?: number;
  empty: string;
  action?: React.ReactNode;
  layout?: string;
  children: React.ReactNode;
}) {
  const isEmpty = React.Children.count(children) === 0;
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
          {title}
          {count !== undefined && <Badge variant="neutral">{count}</Badge>}
        </h2>
        {action}
      </div>
      {isEmpty ? (
        <p className="rounded-2xl border border-zinc-200 bg-white p-10 text-center text-xs text-zinc-500 shadow-xs">
          {empty}
        </p>
      ) : (
        <AnimatedList as="ul" className={cn("motion-stagger", layout)}>
          {children}
        </AnimatedList>
      )}
    </section>
  );
}

/** A link styled like a small outline `Button`. */
export const linkButton =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium whitespace-nowrap text-zinc-800 shadow-xs hover:bg-zinc-50 focus-visible:ring-2 focus-visible:ring-amber-500/40 focus-visible:outline-none";
