import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { CashierDashboard } from "@/features/roles/CashierDashboard";
import { requirePageAccess } from "@/lib/tenant";
import { getCashierDashboardData } from "@/services/role-dashboards.service";

async function CashierDashboardContent() {
  const session = await requirePageAccess("/dashboard/cashier");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  const data = await getCashierDashboardData(session.restaurantId);
  return <CashierDashboard data={data} />;
}

export default function CashierDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton layout="panels" />}>
      <CashierDashboardContent />
    </Suspense>
  );
}
