import React, { Suspense } from "react";
import { requirePageAccess } from "@/lib/tenant";
import { LoyaltyWorkspace } from "@/features/loyalty/LoyaltyWorkspace";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function LoyaltyContent() {
  await requirePageAccess("/dashboard/customers");
  return <LoyaltyWorkspace />;
}

export default function LoyaltyPage() {
  return (
    <Suspense fallback={<PageSkeleton stats={6} layout="panels" />}>
      <LoyaltyContent />
    </Suspense>
  );
}
