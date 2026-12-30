"use client";

import React, { useEffect, useState } from "react";
import { UrlTabs, useUrlState } from "@/components/ui/UrlTabs";
import { Loading, Problem } from "@/features/complaints/parts";
import { useFetched } from "@/features/complaints/request";
import { marketingApi } from "@/features/marketing/api";
import { TOPICS } from "@/lib/realtime/topics";
import { AutomationsTab } from "./AutomationsTab";
import { CampaignBuilder } from "./CampaignBuilder";
import { CampaignsTab } from "./CampaignsTab";
import { SegmentsTab, TemplatesTab } from "./LibraryTabs";
import { CampaignAnalytics, CampaignOverview, type Job } from "./SummaryTabs";
import type { Campaign, CatalogData, Design, Rights, Segments, Templates } from "./shared";

const TABS = [["overview", "Overview"], ["campaigns", "All Campaigns"], ["automations", "Automations"], ["segments", "Customer Segments"], ["templates", "Message Templates"], ["scheduled", "Scheduled Messages"], ["analytics", "Analytics"]] as const;

export function CampaignsWorkspace() {
  const { params, go } = useUrlState();
  const tab = TABS.find(([id]) => id === params.get("tab"))?.[0] ?? "overview";
  const main = useFetched<{ campaigns: Campaign[]; jobs: Job[]; can: Rights }>("/api/campaigns", TOPICS.campaigns);
  const catalog = useFetched<CatalogData>("/api/loyalty/catalog", TOPICS.loyaltySetup);
  const segments = useFetched<Segments>("/api/campaigns/audience", TOPICS.campaigns);
  const templates = useFetched<Templates>("/api/campaigns/templates", TOPICS.campaigns);
  const [designs, setDesigns] = useState<Design[]>([]);
  const [building, setBuilding] = useState<Campaign | "new" | null>(null);
  // Designs are optional: without Marketing Studio a campaign simply has no picture.
  useEffect(() => { marketingApi<Design[]>("designs").then(setDesigns, () => undefined); }, []);

  const error = main.error ?? catalog.error;
  if (!main.data || !catalog.data) return error ? <Problem text={error} retry={() => Promise.all([main.refresh(), catalog.refresh()])} /> : <Loading />;
  const { campaigns, jobs, can: rights } = main.data;
  const { timezone: zone, currency } = catalog.data.restaurant;
  const list = { campaigns, zone, currency, rights, onNew: () => setBuilding("new"), onEdit: setBuilding, refresh: main.refresh };
  const waiting = (state: { error: string | null; refresh: () => Promise<unknown> }) => (state.error ? <Problem text={state.error} retry={state.refresh} /> : <Loading />);

  return (
    <div className="space-y-5">
      <div><h1 className="text-xl font-bold tracking-tight text-zinc-900">Campaigns</h1><p className="text-xs text-zinc-500">Messages and offers for customers who agreed to receive them.</p></div>
      <UrlTabs label="Campaigns" tabs={TABS} current={tab} onOpen={(next) => go({ tab: next })} />
      <div key={tab} className="motion-enter">
        {tab === "overview" && <CampaignOverview campaigns={campaigns} jobs={jobs} zone={zone} rights={rights} refresh={main.refresh} onOpen={(next) => go({ tab: next })} />}
        {tab === "campaigns" && <CampaignsTab {...list} />}
        {tab === "scheduled" && <CampaignsTab {...list} scheduledOnly />}
        {tab === "automations" && <AutomationsTab catalog={catalog.data} segments={segments.data} rights={rights} zone={zone} />}
        {tab === "segments" && (segments.data ? <SegmentsTab segments={segments.data} catalog={catalog.data} rights={rights} refresh={segments.refresh} /> : waiting(segments))}
        {tab === "templates" && (templates.data ? <TemplatesTab templates={templates.data} rights={rights} refresh={templates.refresh} /> : waiting(templates))}
        {tab === "analytics" && <CampaignAnalytics campaigns={campaigns} currency={currency} zone={zone} />}
      </div>
      {building && <CampaignBuilder campaign={building === "new" ? null : building} catalog={catalog.data} segments={segments.data} templates={templates.data} designs={designs} rights={rights} onClose={() => setBuilding(null)} onSaved={() => void main.refresh()} />}
    </div>
  );
}
