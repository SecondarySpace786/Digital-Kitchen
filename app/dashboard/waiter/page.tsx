import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { WaiterDashboard } from "@/features/roles/WaiterDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getWaiterDashboardData } from "@/services/role-dashboards.service";

export default async function WaiterDashboardPage() {
  const session = await requirePageAccess("/dashboard/waiter");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getWaiterDashboardData({ ...session, restaurantId: session.restaurantId });
  return <WaiterDashboard data={data} />;
}
