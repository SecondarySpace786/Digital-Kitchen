import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { RiderDashboard } from "@/features/roles/RiderDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getRiderDashboardData } from "@/services/role-dashboards.service";

export default async function RiderDashboardPage() {
  const session = await requirePageAccess("/dashboard/rider");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getRiderDashboardData({ ...session, restaurantId: session.restaurantId });
  return <RiderDashboard data={data} />;
}
