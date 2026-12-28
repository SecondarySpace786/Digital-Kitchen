import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { ManagerDashboard } from "@/features/roles/ManagerDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getManagerDashboardData } from "@/services/role-dashboards.service";

async function ManagerDashboardContent() {
  const session = await requirePageAccess("/dashboard/manager");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getManagerDashboardData(session.restaurantId);
  return <ManagerDashboard data={data} />;
}

export default function ManagerDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton layout="panels" />}>
      <ManagerDashboardContent />
    </Suspense>
  );
}
