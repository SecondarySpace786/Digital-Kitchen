import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requireTenantPageSession } from "@/lib/tenant";
import { getDeliveryWorkspaceData } from "@/services/delivery.service";
import { DeliveryManager } from "@/features/delivery/DeliveryManager";

async function DeliveryContent() {
  const session = await requireTenantPageSession([
    "OWNER",
    "MANAGER",
    "WAITER",
    "CASHIER",
  ]);
  const canManage = session.role === "OWNER" || session.role === "MANAGER";

  let data: Awaited<ReturnType<typeof getDeliveryWorkspaceData>> | null = null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      data = await getDeliveryWorkspaceData(session.restaurantId, "monthly");
    } catch (error) {
      console.warn("[DELIVERY_PAGE_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!data) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load delivery management because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <DeliveryManager
          canManage={canManage}
          initialData={{
            currency: "USD",
            restaurantName: session.restaurantName ?? "TableOS",
            restaurantSlug: session.restaurantSlug ?? "workspace",
            overview: {
              totalDeliveries: 0,
              activeDeliveries: 0,
              pendingDeliveries: 0,
              completedDeliveries: 0,
              cancelledDeliveries: 0,
              failedDeliveries: 0,
              totalRevenue: 0,
              totalDeliveryFees: 0,
              avgDeliveryMinutes: 0,
            },
            deliveries: [],
            riders: [],
            riderPerformance: [],
            settings: {
              isEnabled: true,
              defaultFee: 0,
              minOrderAmount: 0,
              freeDeliveryThreshold: null,
              estimatedMinutes: 35,
              availableHours: "11:00 AM - 11:00 PM",
              areaFees: [],
              paymentOptions: ["CASH", "CARD"],
            },
            menuItems: [],
          }}
        />
      </>
    );
  }

  return <DeliveryManager initialData={data} canManage={canManage} />;
}

export default function DeliveryPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
          <div className="h-72 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
        </div>
      }
    >
      <DeliveryContent />
    </Suspense>
  );
}
