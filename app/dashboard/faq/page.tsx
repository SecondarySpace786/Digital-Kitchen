import React, { Suspense } from "react";
import { requireTenantPageSession } from "@/lib/tenant";
import { FaqCenter } from "@/features/faq/FaqCenter";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function FaqContent() {
  await requireTenantPageSession();
  return <FaqCenter />;
}

export default function FaqPage() {
  return (
    <Suspense
      fallback={<PageSkeleton layout="panels" />}
    >
      <FaqContent />
    </Suspense>
  );
}
