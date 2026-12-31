import React, { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { can, canVisit } from "@/lib/access";
import { ANALYTICS, tabsFor, type PageKey } from "@/lib/analytics/pages";
import { requirePageAccess } from "@/lib/tenant";
import { AnalyticsPage } from "./AnalyticsPage";

async function Content({ page }: { page: PageKey }) {
  const session = await requirePageAccess(ANALYTICS[page].path);
  if (!session.restaurantId) return <WorkspaceNoticeBanner />;
  const tabs = tabsFor(page).filter(([, tab]) => can(session, ...tab.any)).map(([key]) => key);
  const rights = { configure: can(session, "settings.manage"), colleagues: can(session, "staff.manage"), purchase: canVisit(session, "/dashboard/inventory/purchases"), review: can(session, "reports.view", "finance.reports"), costs: can(session, "finance.view", "finance.reports", "inventory.costs") };
  return <AnalyticsPage key={page} page={page} tabs={tabs} rights={rights} />;
}

/** The page of one analytics destination. Its address decides the tab, so links, refresh and the back button work. */
export const analyticsPage = (page: PageKey) => function Page() {
  return <Suspense fallback={<PageSkeleton stats={4} layout="table" />}><Content page={page} /></Suspense>;
};
