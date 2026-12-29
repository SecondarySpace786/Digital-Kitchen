import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { getWorkforceDashboardData } from "@/services/workforce.service";
import { WorkforceHub } from "@/features/workforce/WorkforceHub";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function WorkforceSectionContent({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const session = await requirePageAccess("/dashboard/workforce");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const { section } = await params;
  const data = await getWorkforceDashboardData(session.restaurantId);
  return <WorkforceHub initialData={data} section={section} />;
}

export default function WorkforceSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WorkforceSectionContent params={params} />
    </Suspense>
  );
}
