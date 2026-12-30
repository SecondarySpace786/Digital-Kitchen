"use client";

import React from "react";
import Link from "next/link";
import { Settings } from "lucide-react";
import { UrlTabs, useUrlState } from "@/components/ui/UrlTabs";
import { Loading, Problem } from "@/features/complaints/parts";
import { useFetched, type Wire } from "@/features/complaints/request";
import { settingsHref } from "@/lib/navigation/items";
import { TOPICS } from "@/lib/realtime/topics";
import type { Catalog } from "@/services/loyalty/catalog.service";
import { CouponsTab, LevelsTab, RewardsTab, StampsTab } from "./CatalogTabs";
import { PointsHistoryTab, ReferralsTab } from "./HistoryTabs";
import { MemberPanel } from "./MemberPanel";
import { MembersTab } from "./MembersTab";
import { OverviewTab } from "./OverviewTab";
import { LINK } from "./shared";

const TABS = [["overview", "Overview"], ["members", "Members"], ["levels", "Membership Levels"], ["history", "Points History"], ["rewards", "Reward Store"], ["coupons", "Coupons"], ["stamps", "Stamp Cards"], ["referrals", "Referrals"]] as const;

export function LoyaltyWorkspace({ mayManage, mayEditMembers, mayExport, mayConfigure }: { mayManage: boolean; mayEditMembers: boolean; mayExport: boolean; mayConfigure: boolean }) {
  const { params, go } = useUrlState();
  const { data: catalog, error, refresh } = useFetched<Wire<Catalog>>("/api/loyalty/catalog", TOPICS.loyaltySetup);
  const tab = TABS.find(([id]) => id === params.get("tab"))?.[0] ?? "overview";
  const member = params.get("member");
  const card = params.get("card") ?? "";
  const open = (id: string) => go({ member: id });
  const editing = catalog && { catalog, mayManage, refresh };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-bold tracking-tight text-zinc-900">Loyalty &amp; Rewards</h1><p className="text-xs text-zinc-500">Points, levels, rewards and offers for your regular customers.</p></div>
        {mayConfigure && <Link href={settingsHref("loyalty")} className={LINK}><Settings className="h-3.5 w-3.5" />Program rules</Link>}
      </div>
      <UrlTabs label="Loyalty and rewards" tabs={TABS} current={tab} onOpen={(next) => go({ tab: next, member: null, card: null })} />
      <div key={tab} className="motion-enter">
        {tab === "overview" ? <OverviewTab /> : tab === "history" ? <PointsHistoryTab mayExport={mayExport} onOpen={open} />
          : !catalog || !editing ? (error ? <Problem text={error} retry={refresh} /> : <Loading />)
          : tab === "members" ? <MembersTab key={card} catalog={catalog} card={card} mayManage={mayEditMembers} mayExport={mayExport} onOpen={open} />
          : tab === "levels" ? <LevelsTab {...editing} /> : tab === "rewards" ? <RewardsTab {...editing} /> : tab === "coupons" ? <CouponsTab {...editing} /> : tab === "stamps" ? <StampsTab {...editing} />
          : <ReferralsTab enabled={catalog.settings.referral.enabled} onOpen={open} />}
      </div>
      {member && catalog && <MemberPanel key={member} id={member} catalog={catalog} mayManage={mayEditMembers} onClose={() => go({ member: null })} />}
    </div>
  );
}
