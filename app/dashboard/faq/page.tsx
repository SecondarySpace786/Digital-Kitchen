import React, { Suspense } from "react";
import { requireTenantPageSession } from "@/lib/tenant";
import { FaqCenter } from "@/features/faq/FaqCenter";

async function FaqContent() {
  await requireTenantPageSession();
  return <FaqCenter />;
}

export default function FaqPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl space-y-4">
          <div className="h-36 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
          <div className="h-64 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
        </div>
      }
    >
      <FaqContent />
    </Suspense>
  );
}
