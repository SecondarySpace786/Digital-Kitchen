import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { RiderDashboard } from "@/features/roles/RiderDashboard";
import { RiderWorkspace } from "@/features/rider/RiderWorkspace";
import { requirePageAccess } from "@/lib/tenant";
import { deliveryReady } from "@/services/delivery/ready";
import { requireRider } from "@/services/delivery/rider-identity.service";
import { riderHome } from "@/services/delivery/rider-work.service";
import { getRiderDashboardData } from "@/services/role-dashboards.service";

async function RiderDashboardContent() {
  const session = await requirePageAccess("/dashboard/rider");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  if (await deliveryReady()) {
    if (session.role !== "RIDER") redirect("/dashboard/delivery?tab=riders");
    const rider = await requireRider({ ...session, restaurantId: session.restaurantId }).catch(() => null);
    if (!rider) return <WorkspaceNoticeBanner title="Your rider record is missing" description="Ask your manager to open Delivery, Riders and add you as a rider. Your orders appear here right after that." />;
    return <RiderWorkspace first={await riderHome(rider)} />;
  }
  const data = await getRiderDashboardData({ ...session, restaurantId: session.restaurantId });
  return <RiderDashboard data={data} />;
}

export default function RiderDashboardPage() {
  return (
    <Suspense fallback={<PageSkeleton layout="panels" />}>
      <RiderDashboardContent />
    </Suspense>
  );
}
