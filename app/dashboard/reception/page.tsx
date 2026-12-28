import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { ReceptionDashboard } from "@/features/roles/ReceptionDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getReceptionDashboardData } from "@/services/role-dashboards.service";

async function ReceptionDashboardContent() {
  const session = await requirePageAccess("/dashboard/reception");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getReceptionDashboardData({ ...session, restaurantId: session.restaurantId });
  return <ReceptionDashboard data={data} />;
}

export default function ReceptionDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton layout="panels" />}>
      <ReceptionDashboardContent />
    </Suspense>
  );
}
