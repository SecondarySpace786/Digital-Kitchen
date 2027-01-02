import React, { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { OfficeScreen } from "@/features/organization/OfficeScreen";
import { PAGE_RULES } from "@/lib/access";
import { ORG_PERMISSION_KEYS } from "@/lib/organization/roles";
import { requirePageAccess } from "@/lib/tenant";
import { organizationActor } from "@/services/organization/context";

interface Props {
  params: Promise<{ section?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function OfficeContent({ params, searchParams }: Props) {
  const [{ section }, query] = await Promise.all([params, searchParams]);
  const name = (section ?? []).join("/");
  const href = name ? `/dashboard/organization/${name}` : "/dashboard/organization";
  if (!PAGE_RULES[href]) notFound();

  const session = await requirePageAccess(href);
  if (!session.restaurantId || !session.organizationId) notFound();
  const actor = await organizationActor({ ...session, restaurantId: session.restaurantId });

  return (
    <OfficeScreen
      section={name}
      userId={actor.userId}
      seatId={actor.seatId}
      organization={actor.organization.name}
      currency={actor.organization.currency}
      timezone={actor.organization.timezone}
      permissions={ORG_PERMISSION_KEYS.filter((key) => actor.can(key))}
      params={Object.fromEntries(Object.entries(query).flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : [])))}
    />
  );
}

export default function OfficePage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OfficeContent {...props} />
    </Suspense>
  );
}
