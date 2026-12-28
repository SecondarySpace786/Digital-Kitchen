import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { RiderDashboard } from "@/features/roles/RiderDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getRiderDashboardData } from "@/services/role-dashboards.service";

async function RiderDashboardContent() {
  const session = await requirePageAccess("/dashboard/rider");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getRiderDashboardData({ ...session, restaurantId: session.restaurantId });
  return <RiderDashboard data={data} />;
}

export default function RiderDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton layout="panels" />}>
      <RiderDashboardContent />
    </Suspense>
  );
}
