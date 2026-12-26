import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { CashierDashboard } from "@/features/roles/CashierDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getCashierDashboardData } from "@/services/role-dashboards.service";

export default async function CashierDashboardPage() {
  const session = await requirePageAccess("/dashboard/cashier");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getCashierDashboardData(session.restaurantId);
  return <CashierDashboard data={data} />;
}
