import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { WaiterDashboard } from "@/features/roles/WaiterDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getWaiterDashboardData } from "@/services/role-dashboards.service";

async function WaiterDashboardContent() {
  const session = await requirePageAccess("/dashboard/waiter");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getWaiterDashboardData({ ...session, restaurantId: session.restaurantId });
  return <WaiterDashboard data={data} />;
}

export default function WaiterDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton layout="panels" />}>
      <WaiterDashboardContent />
    </Suspense>
  );
}
