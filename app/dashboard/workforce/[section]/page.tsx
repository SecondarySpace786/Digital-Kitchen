import React, { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { seesPay } from "@/lib/access";
import { requirePageAccess } from "@/lib/tenant";
import { getWorkforceDashboardData } from "@/services/workforce.service";
import { WorkforceHub } from "@/features/workforce/WorkforceHub";
import { StaffShiftsPanel } from "@/features/staff/StaffShiftsPanel";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

const SECTIONS = ["attendance", "schedule", "shifts", "payroll", "leave", "tasks", "announcements", "documents"];

async function WorkforceSectionContent({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!SECTIONS.includes(section)) notFound();
  const session = await requirePageAccess("/dashboard/workforce");
  if (!session.restaurantId) {
    return <WorkspaceNoticeBanner />;
  }
  if (section === "shifts") return <StaffShiftsPanel />;
  const pay = seesPay(session);
  if (section === "payroll" && !pay) redirect("/dashboard/workforce");
  const data = await getWorkforceDashboardData(session.restaurantId, { pay });
  return <WorkforceHub initialData={data} section={section} />;
}

export default function WorkforceSectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <WorkforceSectionContent params={params} />
    </Suspense>
  );
}
