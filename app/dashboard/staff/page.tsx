import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { listKitchenStations } from "@/services/kitchen.service";
import { getTeamOptions, listStaffMembers } from "@/services/staff.service";
import { StaffManager } from "@/features/staff/StaffManager";
import { StaffShiftsPanel } from "@/features/staff/StaffShiftsPanel";
import { ActivityPanel } from "@/features/staff/ActivityPanel";
import { AssignmentsPanel } from "@/features/staff/AssignmentsPanel";
import { LiveTeamPanel } from "@/features/staff/LiveTeamPanel";
import { PreviewPanel, RolesPanel } from "@/features/staff/RolesPanel";
import { TeamTabs } from "@/features/staff/TeamTabs";
import type { TeamMember, TeamRole } from "@/features/staff/team";
import { isOwner } from "@/lib/access";

async function StaffContent() {
  const session = await requirePageAccess("/dashboard/staff");

  let staffData: {
    rows: Array<
      Omit<Awaited<ReturnType<typeof listStaffMembers>>[number], "lastLoginAt"> & {
        lastLoginAt: string | null;
      }
    >;
    stations: Array<{ id: string; name: string; code: string }>;
    options: Awaited<ReturnType<typeof getTeamOptions>>;
  } | null = null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      const [staff, stations, options] = await Promise.all([
        listStaffMembers(session.restaurantId),
        listKitchenStations(session.restaurantId),
        getTeamOptions(session.restaurantId),
      ]);

      const rows = staff.map((member) => ({
        ...member,
        lastLoginAt: member.lastLoginAt
          ? member.lastLoginAt.toISOString()
          : null,
      }));

      staffData = {
        options,
        rows,
        stations: stations.map((s) => ({
          id: s.id,
          name: s.name,
          code: s.code,
        })),
      };
    } catch (error) {
      console.warn("[STAFF_PAGE_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!staffData) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load staff directory because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <StaffManager initialStaff={[]} stations={[]} customRoles={[]} isOwner={false} />
      </>
    );
  }

  const owner = isOwner(session.role);
  const members = staffData.rows as unknown as TeamMember[];
  const roles = staffData.options.roles as unknown as TeamRole[];
  const options = { ...staffData.options, stations: staffData.stations };

  return (
    <TeamTabs
      tabs={[
        {
          id: "employees",
          label: "Employees",
          content: (
            <StaffManager
              initialStaff={staffData.rows}
              stations={staffData.stations}
              customRoles={roles}
              isOwner={owner}
            />
          ),
        },
        { id: "live", label: "Live team", content: <LiveTeamPanel /> },
        { id: "assignments", label: "Assignments", content: <AssignmentsPanel members={members} options={options} /> },
        ...(owner
          ? [
              { id: "roles", label: "Roles and permissions", content: <RolesPanel roles={roles} members={members} /> },
              { id: "preview", label: "Preview as role", content: <PreviewPanel members={members} /> },
            ]
          : []),
        { id: "shifts", label: "Shifts and attendance", content: <StaffShiftsPanel /> },
        { id: "activity", label: "Activity", content: <ActivityPanel /> },
      ]}
    />
  );
}

export default function StaffPage() {
  return (
    <Suspense
      fallback={
        <div className="h-48 animate-pulse rounded-2xl bg-white border border-zinc-200" />
      }
    >
      <StaffContent />
    </Suspense>
  );
}
