import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { ManagerDashboard } from "@/features/roles/ManagerDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getManagerDashboardData } from "@/services/role-dashboards.service";

export default async function ManagerDashboardPage() {
  const session = await requirePageAccess("/dashboard/manager");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getManagerDashboardData(session.restaurantId);
  return <ManagerDashboard data={data} />;
}
