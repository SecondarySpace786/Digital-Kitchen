import React, { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { SyncCenter } from "@/features/sync/SyncCenter";
import { BrowserOnly } from "@/features/sync/BrowserOnly";
import { prisma } from "@/lib/prisma";
import { requirePageAccess } from "@/lib/tenant";
import { isSupervisor } from "@/services/pos/context";

export const metadata = { title: "Sync Center" };

async function Content() {
  const session = await requirePageAccess("/dashboard/sync");
  if (!session.restaurantId) return <WorkspaceNoticeBanner />;
  const actor = { ...session, restaurantId: session.restaurantId };
  const { currency } = await prisma.restaurant.findUniqueOrThrow({ where: { id: actor.restaurantId }, select: { currency: true } });
  return <BrowserOnly><SyncCenter signedIn scope={{ restaurantId: actor.restaurantId, userId: actor.userId, supervisor: isSupervisor(actor) }} currency={currency} /></BrowserOnly>;
}

export default function SyncPage() {
  return <Suspense fallback={<PageSkeleton />}><Content /></Suspense>;
}
