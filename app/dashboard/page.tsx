import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { createEmptyDashboardOverview } from "@/lib/dashboard-fallback";
import { requireTenantPageSession } from "@/lib/tenant";
import { getRestaurantDashboardOverview } from "@/services/dashboard.service";
import { DashboardOverview } from "@/features/dashboard/DashboardOverview";

async function DashboardContent() {
  const session = await requireTenantPageSession();

  let data: Awaited<ReturnType<typeof getRestaurantDashboardOverview>> | null =
    null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      data = await getRestaurantDashboardOverview(session.restaurantId);
    } catch (error) {
      console.warn("[DASHBOARD_OVERVIEW_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!data) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Offline"
            description="PostgreSQL is currently unreachable, so preview workspace metrics are shown. All navigation and temporary PIN session controls remain active."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <DashboardOverview data={createEmptyDashboardOverview()} />
      </>
    );
  }

  return <DashboardOverview data={data} />;
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl bg-white border border-zinc-200" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-2xl bg-white border border-zinc-200"
              />
            ))}
          </div>
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
