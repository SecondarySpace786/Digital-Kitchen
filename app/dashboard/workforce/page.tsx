import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { seesPay } from "@/lib/access";
import { requirePageAccess } from "@/lib/tenant";
import { getWorkforceDashboardData } from "@/services/workforce.service";
import { WorkforceHub } from "@/features/workforce/WorkforceHub";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function WorkforceContent() {
  const session = await requirePageAccess("/dashboard/workforce");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getWorkforceDashboardData(session.restaurantId, { pay: seesPay(session) });
  return <WorkforceHub initialData={data} section="overview" />;
}

export default function WorkforcePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WorkforceContent />
    </Suspense>
  );
}
