import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requireTenantPageSession } from "@/lib/tenant";
import { listKitchenStations } from "@/services/kitchen.service";
import { listStaffMembers } from "@/services/staff.service";
import { StaffManager } from "@/features/staff/StaffManager";
import { StaffShiftsPanel } from "@/features/staff/StaffShiftsPanel";

async function StaffContent() {
  const session = await requireTenantPageSession(["OWNER", "MANAGER"]);

  let staffData: {
    rows: Array<
      Omit<Awaited<ReturnType<typeof listStaffMembers>>[number], "lastLoginAt"> & {
        lastLoginAt: string | null;
      }
    >;
    stations: Array<{ id: string; name: string; code: string }>;
  } | null = null;
  let dbFailed = false;

  if (session.restaurantId) {
    try {
      const [staff, stations] = await Promise.all([
        listStaffMembers(session.restaurantId),
        listKitchenStations(session.restaurantId),
      ]);

      const rows = staff.map((member) => ({
        ...member,
        lastLoginAt: member.lastLoginAt
          ? member.lastLoginAt.toISOString()
          : null,
      }));

      staffData = {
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
        <StaffManager initialStaff={[]} stations={[]} />
      </>
    );
  }

  return (
    <div className="space-y-6">
      <StaffManager
        initialStaff={staffData.rows}
        stations={staffData.stations}
      />
      <StaffShiftsPanel />
    </div>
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
