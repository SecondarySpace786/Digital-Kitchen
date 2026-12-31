import React, { Suspense } from "react";
import { requirePageAccess } from "@/lib/tenant";
import { BusinessIntelligenceHub } from "@/features/analytics/BusinessIntelligenceHub";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function AnalyticsContent() {
  await requirePageAccess("/dashboard/analytics");
  return <BusinessIntelligenceHub />;
}

export default function AnalyticsPage() {
  return (
    <Suspense fallback={<PageSkeleton stats={6} layout="panels" />}>
      <AnalyticsContent />
    </Suspense>
  );
}
