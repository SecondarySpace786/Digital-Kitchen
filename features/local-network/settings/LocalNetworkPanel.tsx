"use client";

import React, { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { UrlTabs, useUrlState } from "@/components/ui/UrlTabs";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { useLocalNetwork, type Network } from "./data";
import { DevicesTab } from "./DevicesTab";
import { DiagnosticsTab } from "./DiagnosticsTab";
import { HubTab } from "./HubTab";
import { LogsTab } from "./LogsTab";
import { OverviewTab } from "./OverviewTab";
import { PairTab } from "./PairTab";
import { PrintersTab } from "./PrintersTab";
import { SecurityTab } from "./SecurityTab";
import { SyncTab } from "./SyncTab";

const TABS = [["overview", "Overview"], ["hub", "Local Hub"], ["devices", "Connected Devices"], ["pair", "Pair Device"], ["sync", "Synchronization"], ["printers", "Printers"], ["logs", "Activity Logs"], ["diagnostics", "Diagnostics"], ["security", "Security"]] as const;
type Tab = (typeof TABS)[number][0];

export function LocalNetworkPanel() {
  const state = useLocalNetwork();
  const { params, go } = useUrlState();
  const [device, setDevice] = useState<string | null>(null);
  const tab = TABS.find(([id]) => id === params.get("tab"))?.[0] ?? "overview";
  const open = (next: Tab) => go({ tab: next === "overview" ? null : next });

  if (state.notReady) return <WorkspaceNoticeBanner title="One database step left" description="The Local Hub needs new tables. Run pnpm db:deploy, then reload this page." />;
  const network = state.overview ? (state as Network) : null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-lg font-bold text-zinc-900">Local Network</h2><p className="text-xs text-zinc-500">Keeps tills, kitchen and waiters working together when the internet is away.</p></div>
        <Button size="sm" variant="outline" onClick={() => void state.reload()} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>Refresh</Button>
      </div>
      <UrlTabs label="Local Network" tabs={TABS} current={tab} onOpen={open} />
      {!network ? (state.error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{state.error}</p> : <PageSkeleton layout="panels" />) : (
        <>
          {tab === "overview" && <OverviewTab network={network} />}
          {tab === "hub" && <HubTab network={network} />}
          {tab === "devices" && <DevicesTab network={network} onActivity={(id) => { setDevice(id); open("logs"); }} />}
          {tab === "pair" && <PairTab network={network} />}
          {tab === "sync" && <SyncTab network={network} />}
          {tab === "printers" && <PrintersTab network={network} />}
          {tab === "logs" && <LogsTab key={device ?? "all"} network={network} deviceId={device} onDevice={setDevice} />}
          {tab === "diagnostics" && <DiagnosticsTab network={network} />}
          {tab === "security" && <SecurityTab network={network} />}
        </>
      )}
    </div>
  );
}
