import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { getPosBootstrapData } from "@/services/pos.service";
import { PosWorkspace } from "@/features/pos/PosWorkspace";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function PosContent() {
  const session = await requirePageAccess("/dashboard/pos");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getPosBootstrapData(session.restaurantId);
  return <PosWorkspace initialData={data} />;
}

export default function PosPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PosContent />
    </Suspense>
  );
}
