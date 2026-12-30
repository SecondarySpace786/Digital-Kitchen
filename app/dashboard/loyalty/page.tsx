import React, { Suspense } from "react";
import { connection } from "next/server";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { LoyaltyWorkspace } from "@/features/loyalty/LoyaltyWorkspace";
import { can, canVisit } from "@/lib/access";
import { SETTINGS_HREF } from "@/lib/navigation/items";
import { requirePageAccess } from "@/lib/tenant";
import { loyaltyReady } from "@/services/loyalty/ready";

async function LoyaltyContent() {
  const session = await requirePageAccess("/dashboard/loyalty");
  await connection();
  if (!session.restaurantId) return <WorkspaceNoticeBanner />;
  if (!(await loyaltyReady())) return <WorkspaceNoticeBanner title="One database step left" description="Loyalty needs new tables. Apply prisma/phase06.sql if you have not yet, then prisma/phase07.sql, and reload this page. Until then customers keep earning points as before." />;
  const manage = can(session, "customers.manage");
  return <LoyaltyWorkspace mayManage={can(session, "loyalty.manage")} mayEditMembers={manage && can(session, "customers.loyalty")} mayExport={manage} mayConfigure={can(session, "loyalty.manage") && canVisit(session, SETTINGS_HREF)} />;
}

export default function LoyaltyPage() {
  return (
    <Suspense fallback={<PageSkeleton stats={6} layout="panels" />}>
      <LoyaltyContent />
    </Suspense>
  );
}
