import React, { Suspense } from "react";
import { WorkspaceNoticeBanner } from "@/components/ui/WorkspaceNoticeBanner";
import { requireTenantPageSession } from "@/lib/tenant";
import { getFloorZonesLayout, listTables } from "@/services/table.service";
import { listStaffMembers } from "@/services/staff.service";
import { TablesManager } from "@/features/tables/TablesManager";

async function TablesContent() {
  const session = await requireTenantPageSession([
    "OWNER",
    "MANAGER",
    "WAITER",
  ]);
  const canManage = session.role === "OWNER" || session.role === "MANAGER";

  let tablesData: {
    tables: Awaited<ReturnType<typeof listTables>>;
    waiters: Array<{ id: string; name: string; role: string }>;
    zonesLayout: Awaited<ReturnType<typeof getFloorZonesLayout>>;
  } | null = null;
  let dbFailed = false;

  if (session.restaurantId && session.restaurantSlug) {
    try {
      const [tables, staff, zonesLayout] = await Promise.all([
        listTables(session.restaurantId),
        listStaffMembers(session.restaurantId),
        getFloorZonesLayout(session.restaurantId),
      ]);

      const waiters = staff
        .filter(
          (s: { id: string; name: string; role: string; isActive: boolean }) =>
            s.isActive &&
            (s.role === "WAITER" || s.role === "MANAGER" || s.role === "OWNER")
        )
        .map((s: { id: string; name: string; role: string }) => ({
          id: s.id,
          name: s.name,
          role: s.role,
        }));

      tablesData = { tables, waiters, zonesLayout };
    } catch (error) {
      console.warn("[TABLES_PAGE_FALLBACK]", error);
      dbFailed = true;
    }
  }

  if (!tablesData || !session.restaurantSlug) {
    return (
      <>
        {dbFailed ? (
          <WorkspaceNoticeBanner
            title="Temporary PIN Mode · Database Unavailable"
            description="Could not load saved tables because PostgreSQL is offline."
          />
        ) : (
          <WorkspaceNoticeBanner />
        )}
        <TablesManager
          restaurantName={session.restaurantName ?? "Smart Restaurant OS"}
          restaurantSlug={session.restaurantSlug ?? "workspace"}
          initialTables={[]}
          waiters={[]}
          canManage={canManage}
        />
      </>
    );
  }

  return (
    <TablesManager
      restaurantName={session.restaurantName ?? "Restaurant"}
      restaurantSlug={session.restaurantSlug}
      initialTables={tablesData.tables}
      initialZonesLayout={tablesData.zonesLayout}
      waiters={tablesData.waiters}
      canManage={canManage}
    />
  );
}

export default function TablesPage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl bg-white border border-zinc-200" />
      }
    >
      <TablesContent />
    </Suspense>
  );
}
