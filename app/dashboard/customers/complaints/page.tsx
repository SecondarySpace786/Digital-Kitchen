import React, { Suspense } from "react";
import { connection } from "next/server";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { ComplaintsWorkspace } from "@/features/customers/ComplaintsWorkspace";
import { can } from "@/lib/access";
import { localDay } from "@/lib/finance/period";
import { requirePageAccess } from "@/lib/tenant";
import { cxReady } from "@/services/cx/ready";
import { getRestaurantSettings } from "@/services/restaurant.service";

async function ComplaintsContent() {
  const session = await requirePageAccess("/dashboard/customers/complaints");
  await connection();
  if (!session.restaurantId) return <WorkspaceNoticeBanner />;
  if (!(await cxReady())) return <WorkspaceNoticeBanner title="One database step left" description="Complaints need new tables. Apply prisma/phase06.sql, then reload this page." />;
  const { currency, timezone } = await getRestaurantSettings(session.restaurantId);
  return <ComplaintsWorkspace currency={currency} today={localDay(new Date(), timezone)} mayView={can(session, "complaints.view")} mayManage={can(session, "complaints.manage")} />;
}

export default function ComplaintsPage() {
  return (
    <Suspense fallback={<PageSkeleton stats={6} layout="panels" />}>
      <ComplaintsContent />
    </Suspense>
  );
}
