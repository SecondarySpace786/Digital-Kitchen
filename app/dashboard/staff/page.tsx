import { logError } from "@/lib/log";
import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requirePageAccess } from "@/lib/tenant";
import { listKitchenStations } from "@/services/kitchen.service";
import { getTeamOptions, listStaffMembers, type StaffMember } from "@/services/staff.service";
import { StaffManager } from "@/features/staff/StaffManager";
import { StaffShiftsPanel } from "@/features/staff/StaffShiftsPanel";
import { ActivityPanel } from "@/features/staff/ActivityPanel";
import { AssignmentsPanel } from "@/features/staff/AssignmentsPanel";
import { LiveTeamPanel } from "@/features/staff/LiveTeamPanel";
import { PreviewPanel, RolesPanel } from "@/features/staff/RolesPanel";
import { StaffLoginQrCard } from "@/features/staff/StaffLoginQrCard";
import { TeamTabs } from "@/features/staff/TeamTabs";
import type { TeamMember, TeamRole } from "@/features/staff/team";
import { canVisit, isOwner } from "@/lib/access";
import { PageSkeleton } from "@/components/ui/PageSkeleton";

const EMPTY_OPTIONS = { roles: [], tables: [], stations: [], riders: [], nextEmployeeId: "" };

async function StaffContent() {
  const session = await requirePageAccess("/dashboard/staff");

  const actor = {
    id: session.userId,
    isOwner: isOwner(session.role),
    restaurantName: session.restaurantName ?? "Restaurant",
    restaurantSlug: session.restaurantSlug ?? "",
  };

  let staffData: {
    rows: StaffMember[];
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

      staffData = {
        options,
        rows: staff,
        stations: stations.map((s) => ({
          id: s.id,
          name: s.name,
          code: s.code,
        })),
      };
    } catch (error) {
      logError("STAFF_PAGE_FALLBACK", error);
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
        <StaffManager initialStaff={[]} options={EMPTY_OPTIONS} actor={actor} />
      </>
    );
  }

  const owner = isOwner(session.role);
  const members = staffData.rows as unknown as TeamMember[];
  const roles = staffData.options.roles as unknown as TeamRole[];
  const options = { ...staffData.options, roles, stations: staffData.stations };
  return (
    <div className="space-y-6">
      {session.restaurantSlug && (
        <StaffLoginQrCard
          restaurantName={session.restaurantName ?? "Restaurant"}
          restaurantSlug={session.restaurantSlug}
        />
      )}
      <TeamTabs
        tabs={[
          {
            id: "employees",
            label: "Employees",
            content: (
              <StaffManager initialStaff={staffData.rows} options={options} actor={actor} />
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
          // People who can open Workforce find shift history there.
          ...(canVisit(session, "/dashboard/workforce")
            ? []
            : [{ id: "shifts", label: "Shifts and attendance", content: <StaffShiftsPanel /> }]),
          { id: "activity", label: "Activity", content: <ActivityPanel /> },
        ]}
      />
    </div>
  );
}

export default function StaffPage() {
  return (
    <Suspense
      fallback={<PageSkeleton layout="table" />}
    >
      <StaffContent />
    </Suspense>
  );
}
