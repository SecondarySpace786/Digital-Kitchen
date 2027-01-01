import { logError } from "@/lib/log";
import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { createEmptyDashboardOverview } from "@/lib/dashboard-fallback";
import { requirePageAccess } from "@/lib/tenant";
import { getRestaurantDashboardOverview } from "@/services/dashboard.service";
import { DashboardOverview } from "@/features/dashboard/DashboardOverview";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

async function DashboardContent() {
  const session = await requirePageAccess("/dashboard");

  let data: Awaited<ReturnType<typeof getRestaurantDashboardOverview>> | null =
    null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      data = await getRestaurantDashboardOverview(session.restaurantId);
    } catch (error) {
      logError("DASHBOARD_OVERVIEW_FALLBACK", error);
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
      fallback={<PageSkeleton stats={4} layout="panels" />}
    >
      <DashboardContent />
    </Suspense>
  );
}
