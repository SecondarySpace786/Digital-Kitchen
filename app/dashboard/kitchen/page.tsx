import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requireTenantPageSession } from "@/lib/tenant";
import { listKitchenStations } from "@/services/kitchen.service";
import { KitchenStationsManager } from "@/features/kitchen/KitchenStationsManager";

async function KitchenStationsContent() {
  const session = await requireTenantPageSession([
    "OWNER",
    "MANAGER",
    "KITCHEN",
  ]);
  const canManage = session.role === "OWNER" || session.role === "MANAGER";

  let stations: Awaited<ReturnType<typeof listKitchenStations>> | null = null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      stations = await listKitchenStations(session.restaurantId);
    } catch (error) {
      console.warn("[KITCHEN_PAGE_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!stations) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load saved kitchen stations because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <KitchenStationsManager initialStations={[]} canManage={canManage} />
      </>
    );
  }

  return (
    <KitchenStationsManager
      initialStations={stations}
      canManage={canManage}
    />
  );
}

export default function KitchenPage() {
  return (
    <Suspense
      fallback={
        <div className="h-48 animate-pulse rounded-2xl bg-white border border-zinc-200" />
      }
    >
      <KitchenStationsContent />
    </Suspense>
  );
}
