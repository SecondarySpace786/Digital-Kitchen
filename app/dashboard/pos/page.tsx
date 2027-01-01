import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { getPosData } from "@/services/pos/catalog.service";
import { PosWorkspace } from "@/features/pos/PosWorkspace";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function PosContent() {
  const session = await requirePageAccess("/dashboard/pos");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getPosData({ ...session, restaurantId: session.restaurantId });
  return <PosWorkspace initialData={data} preview={Boolean(session.previewLabel)} />;
}

export default function PosPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PosContent />
    </Suspense>
  );
}
