import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requireTenantPageSession } from "@/lib/tenant";
import { getRestaurantSettings } from "@/services/restaurant.service";
import { getFloorMapData } from "@/services/operations.service";
import { FloorMapManager } from "@/features/floor-map/FloorMapManager";

async function FloorMapContent() {
  const session = await requireTenantPageSession([
    "OWNER",
    "MANAGER",
    "WAITER",
    "CASHIER",
  ]);

  let floorData: Awaited<ReturnType<typeof getFloorMapData>> | null = null;
  let currency = "USD";
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      const [settings, data] = await Promise.all([
        getRestaurantSettings(session.restaurantId),
        getFloorMapData(session.restaurantId),
      ]);
      currency = settings.currency;
      floorData = data;
    } catch (error) {
      console.warn("[FLOOR_MAP_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!floorData) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load floor map because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <FloorMapManager
          initialTables={[]}
          initialRequests={[]}
          currency="USD"
        />
      </>
    );
  }

  return (
    <FloorMapManager
      initialTables={floorData.tables}
      initialRequests={floorData.serviceRequests}
      initialZonesLayout={floorData.zonesLayout}
      currency={currency}
    />
  );
}

export default function FloorMapModulePage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl bg-white border border-zinc-200" />
      }
    >
      <FloorMapContent />
    </Suspense>
  );
}
