"use client";

import React from "react";
import Link from "next/link";
import { Settings } from "lucide-react";
import { UrlTabs, useUrlState } from "@/components/ui/UrlTabs";
import { LINK } from "@/features/loyalty/shared";
import { settingsHref } from "@/lib/navigation/items";
import { AnalyticsTab } from "./AnalyticsTab";
import { DeliveryPanel } from "./DeliveryPanel";
import { LiveMapTab } from "./LiveMapTab";
import { OrdersTab } from "./OrdersTab";
import { OverviewTab } from "./OverviewTab";
import { RidersTab } from "./RidersTab";
import { SettlementsTab } from "./SettlementsTab";
import { ZonesTab } from "./ZonesTab";

const TABS = [["overview", "Overview"], ["orders", "Delivery Orders"], ["map", "Live Map"], ["riders", "Riders"], ["zones", "Delivery Zones"], ["settlements", "Settlements"], ["history", "Delivery History"], ["analytics", "Analytics"]] as const;
type Tab = (typeof TABS)[number][0];
/** Filters belong to one tab, so another tab starts clean. */
const FILTERS = { group: null, search: null, period: null, from: null, to: null, sort: null, zone: null, payment: null, rider: null, page: null, open: null, settlement: null, focus: null };

export interface DeliveryRights { manage: boolean; approve: boolean; settle: boolean; configure: boolean; create: boolean; complaints: boolean }

export function DeliveryHub({ rights }: { rights: DeliveryRights }) {
  const { params, go } = useUrlState();
  const allowed: Record<Tab, boolean> = { overview: rights.manage, orders: rights.manage, map: rights.manage, riders: true, zones: rights.manage, settlements: rights.settle, history: rights.manage, analytics: rights.approve };
  const tabs = TABS.filter(([id]) => allowed[id]);
  const tab = tabs.find(([id]) => id === params.get("tab"))?.[0] ?? (rights.manage ? "overview" : "settlements");
  const open = params.get("open");
  /** Moving to another tab drops the filters of this one, unless the link brings its own. */
  const move = (change: Record<string, string | null>) => go(change.tab && change.tab !== tab ? { ...FILTERS, ...change } : change);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-bold tracking-tight text-zinc-900">Delivery</h1><p className="text-xs text-zinc-500">Orders on the road, riders, zones and cash.</p></div>
        {rights.configure && <Link href={settingsHref("delivery")} className={LINK}><Settings className="h-3.5 w-3.5" />Delivery settings</Link>}
      </div>
      <UrlTabs label="Delivery" tabs={tabs} current={tab} onOpen={(next) => move({ tab: next })} />
      <div key={tab} className="motion-enter">
        {tab === "overview" ? <OverviewTab go={move} mayManage={rights.manage} maySettle={rights.settle} /> : tab === "orders" ? <OrdersTab params={params} go={move} mayCreate={rights.create} /> : tab === "history" ? <OrdersTab params={params} go={move} past />
          : tab === "map" ? <LiveMapTab go={move} focus={params.get("focus")} /> : tab === "riders" ? <RidersTab go={move} open={params.get("rider")} mayEdit={rights.approve} maySettle={rights.settle} /> : tab === "zones" ? <ZonesTab mayEdit={rights.approve} />
          : tab === "settlements" ? <SettlementsTab go={move} params={params} /> : <AnalyticsTab />}
      </div>
      {open && rights.manage && <DeliveryPanel key={open} id={open} mayReport={rights.complaints} onClose={() => go({ open: null })} onMap={(id) => move({ tab: "map", focus: id, open: null })} />}
    </div>
  );
}
