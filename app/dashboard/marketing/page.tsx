import React, { Suspense } from "react";
import { requirePageAccess } from "@/lib/tenant";
import { MarketingStudio } from "@/features/marketing/MarketingStudio";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function StudioContent() {
  await requirePageAccess("/dashboard/marketing");
  return <MarketingStudio />;
}

export default function MarketingStudioPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <StudioContent />
    </Suspense>
  );
}
