import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { CleaningDashboard } from "@/features/roles/CleaningDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getCleaningDashboardData } from "@/services/role-dashboards.service";

async function CleaningDashboardContent() {
  const session = await requirePageAccess("/dashboard/cleaning");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getCleaningDashboardData({ ...session, restaurantId: session.restaurantId });
  return <CleaningDashboard data={data} />;
}

export default function CleaningDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton layout="panels" />}>
      <CleaningDashboardContent />
    </Suspense>
  );
}
