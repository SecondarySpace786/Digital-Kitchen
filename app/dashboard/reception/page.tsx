import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { ReceptionDashboard } from "@/features/roles/ReceptionDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getReceptionDashboardData } from "@/services/role-dashboards.service";

export default async function ReceptionDashboardPage() {
  const session = await requirePageAccess("/dashboard/reception");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getReceptionDashboardData({ ...session, restaurantId: session.restaurantId });
  return <ReceptionDashboard data={data} />;
}
