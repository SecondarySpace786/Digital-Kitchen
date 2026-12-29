import React, { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { canVisit } from "@/lib/access";
import { settingsHref, SETTINGS_HREF } from "@/lib/navigation/items";
import { requirePageAccess } from "@/lib/tenant";
import { MarketingSectionView } from "@/features/marketing/MarketingSectionView";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

const SECTIONS = ["designs", "templates", "campaigns", "calendar", "brand-kit", "usage", "settings"];
const IN_SETTINGS: Record<string, string> = { settings: "gemini", usage: "usage" };

async function SectionContent({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!SECTIONS.includes(section)) notFound();
  const session = await requirePageAccess("/dashboard/marketing");
  if (IN_SETTINGS[section] && canVisit(session, SETTINGS_HREF)) {
    redirect(`${settingsHref("marketing")}&view=${IN_SETTINGS[section]}`);
  }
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
