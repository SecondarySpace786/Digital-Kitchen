import React, { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { canVisit } from "@/lib/access";
import { settingsHref, SETTINGS_HREF } from "@/lib/navigation/items";
import { requirePageAccess } from "@/lib/tenant";
import { MarketingSectionView } from "@/features/marketing/MarketingSectionView";
import { CampaignsWorkspace } from "@/features/campaigns/CampaignsWorkspace";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { loyaltyReady } from "@/services/loyalty/ready";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

const SECTIONS = ["designs", "templates", "campaigns", "calendar", "brand-kit", "usage", "settings"];
const IN_SETTINGS: Record<string, string> = { settings: "gemini", usage: "usage" };

async function SectionContent({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!SECTIONS.includes(section)) notFound();
  if (section === "campaigns") {
    const staff = await requirePageAccess("/dashboard/marketing/campaigns");
    await connection();
    if (!staff.restaurantId) return <WorkspaceNoticeBanner />;
    return (await loyaltyReady()) ? <CampaignsWorkspace /> : <WorkspaceNoticeBanner title="One database step left" description="Campaigns need new tables. Apply prisma/phase06.sql if you have not yet, then prisma/phase07.sql, and reload this page." />;
  }
  const session = await requirePageAccess("/dashboard/marketing");
  if (IN_SETTINGS[section] && canVisit(session, SETTINGS_HREF)) {
    redirect(`${settingsHref("marketing")}&view=${IN_SETTINGS[section]}`);
  }
  return <MarketingSectionView section={section} />;
}

export default function MarketingSubPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SectionContent params={params} />
    </Suspense>
  );
}
