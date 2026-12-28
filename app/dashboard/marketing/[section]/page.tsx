import React, { Suspense } from "react";
import { requirePageAccess } from "@/lib/tenant";
import { MarketingSectionView } from "@/features/marketing/MarketingSectionView";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function SectionContent({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  await requirePageAccess("/dashboard/marketing");
  const { section } = await params;
  return <MarketingSectionView section={section} />;
}

export default function MarketingSubPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SectionContent params={params} />
    </Suspense>
  );
}
