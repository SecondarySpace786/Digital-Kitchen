import { logError } from "@/lib/log";
import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { getDeliveryWorkspaceData } from "@/services/delivery.service";
import { DeliveryManager } from "@/features/delivery/DeliveryManager";
import { DeliveryHub } from "@/features/delivery/hub/DeliveryHub";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { can, canVisit } from "@/lib/access";
import { SETTINGS_HREF } from "@/lib/navigation/items";
import { deliveryReady } from "@/services/delivery/ready";

async function DeliveryContent() {
  const session = await requirePageAccess("/dashboard/delivery");
  const canManage = session.role === "OWNER" || session.role === "MANAGER";
  if (session.restaurantId && (await deliveryReady())) {
    const approve = can(session, "delivery.approve");
    return <DeliveryHub rights={{ manage: can(session, "delivery.manage"), approve, settle: can(session, "delivery.settle"), configure: approve && canVisit(session, SETTINGS_HREF), create: canVisit(session, "/dashboard/pos"), complaints: canVisit(session, "/dashboard/customers/complaints") }} />;
  }

  let data: Awaited<ReturnType<typeof getDeliveryWorkspaceData>> | null = null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      data = await getDeliveryWorkspaceData(session.restaurantId, "monthly");
    } catch (error) {
      logError("DELIVERY_PAGE_FALLBACK", error);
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

  return (
    <div className="space-y-5">
      <WorkspaceNoticeBanner title="One database step left" description="The new delivery page needs new tables. Apply prisma/phase08.sql and prisma/realtime.sql, then reload. Until then you can work as before." />
      <DeliveryManager initialData={data} canManage={canManage} />
    </div>
  );
}

export default function DeliveryPage() {
  return (
    <Suspense
      fallback={<PageSkeleton stats={4} layout="table" />}
    >
      <DeliveryContent />
    </Suspense>
  );
}
