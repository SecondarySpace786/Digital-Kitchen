"use client";

import React, { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, FileText, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ComplaintDetail } from "@/features/complaints/ComplaintDetail";
import { FIELD } from "@/features/complaints/parts";
import { RegisterComplaint } from "@/features/complaints/RegisterComplaint";
import { useFetched } from "@/features/complaints/request";
import { AnalyticsTab, FollowUpsTab, ListTab, OverviewTab, RecoveryTab, ReturningTab, type Listing } from "@/features/complaints/tabs";
import { TOPICS } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";

const TABS = [["overview", "Overview"], ["all", "All Complaints"], ["returning", "Returning Customers"], ["followups", "Follow-ups"], ["recovery", "Service Recovery"], ["analytics", "Analytics"]] as const;
type Tab = (typeof TABS)[number][0];

const PERIODS: [number, string][] = [[1, "Today"], [7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"], [365, "Last year"]];

/** `today` comes from the server in the restaurant's own time zone. */
const rangeFor = (today: string, days: number) => {
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { start: start.toISOString().slice(0, 10), end: today };
};

export function ComplaintsWorkspace({ currency, today, mayView, mayManage }: { currency: string; today: string; mayView: boolean; mayManage: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [days, setDays] = useState(30);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(params.get("new") === "1");
  const basics = useFetched<Listing>("/api/cx/complaints?size=1", TOPICS.complaints);
  const range = rangeFor(today, days);

  // People who only record complaints see their own list, nothing else.
  const tabs = mayView ? TABS : TABS.filter(([id]) => id === "all");
  const asked = params.get("tab");
  const tab: Tab = tabs.find(([id]) => id === asked)?.[0] ?? tabs[0][0];
  const open = params.get("open");
  const go = (change: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(change)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    router.replace(next.size ? `${path}?${next}` : path, { scroll: false });
  };
  const show = (id: string) => go({ open: id });
  const exportUrl = (format: string) => {
    const report = tab === "analytics" ? { report: "analytics", ...range } : Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
    return `/api/cx/export?${new URLSearchParams({ format, ...report })}`;
  };
  const link = "inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-50";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">Complaints &amp; Service Recovery</h1>
          <p className="text-xs text-zinc-500">For staff only. Customers never see anything on this page.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mayView && ["overview", "analytics"].includes(tab) && <select aria-label="Period" value={days} onChange={(event) => setDays(Number(event.target.value))} className={cn(FIELD, "min-h-9 w-auto")}>{PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}
          {mayView && ["all", "analytics"].includes(tab) && <><a className={link} href={exportUrl("csv")} download><Download className="h-3.5 w-3.5" />CSV</a><a className={link} href={exportUrl("pdf")} download><FileText className="h-3.5 w-3.5" />PDF</a></>}
          <Button size="sm" className="h-9" onClick={() => setAdding(true)} disabled={!basics.data}><Plus className="h-3.5 w-3.5" />Add Complaint</Button>
        </div>
      </div>

      {tabs.length > 1 && (
        <div role="tablist" aria-label="Complaints" className="flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200 bg-white p-1">
          {tabs.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => go({ tab: id })} className={cn("shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer", tab === id ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900")}>{label}</button>)}
        </div>
      )}

      <div key={tab} className="motion-enter">
        {tab === "overview" && <OverviewTab currency={currency} range={range} onOpen={show} />}
        {tab === "all" && <ListTab filters={filters} setFilters={setFilters} onOpen={show} />}
        {tab === "returning" && <ReturningTab mayManage={mayManage} />}
        {tab === "followups" && <FollowUpsTab onOpen={show} />}
        {tab === "recovery" && <RecoveryTab currency={currency} onOpen={show} />}
        {tab === "analytics" && <AnalyticsTab range={range} />}
      </div>

      {adding && basics.data && <RegisterComplaint categories={basics.data.categories} staff={basics.data.staff} mayManage={mayManage} firstOrder={params.get("order")} onClose={() => { setAdding(false); if (params.get("new")) go({ new: null, order: null }); }} onSaved={basics.refresh} onOpen={(id) => { setAdding(false); go({ open: id, new: null, order: null }); }} />}
      {open && <ComplaintDetail key={open} id={open} currency={currency} staff={basics.data?.staff ?? []} categories={basics.data?.categories ?? []} limit={basics.data?.settings.limit ?? 0} onClose={() => go({ open: null })} />}
    </div>
  );
}
