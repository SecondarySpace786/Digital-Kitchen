import type { Prisma } from "@prisma/client";
import { can } from "@/lib/access";
import type { TenantSession } from "@/types";

const NOTHING = { id: { in: [] as string[] } };

/**
 * Tables a staff member may see and act on. Unassigned tables stay visible to
 * every waiter, so no table is ever left without someone able to serve it.
 */
export function tableScope(viewer: TenantSession): Prisma.TableWhereInput {
  // Cleaners and receptionists given dining zones work only within them.
  if ((viewer.role === "CLEANING" || viewer.role === "RECEPTIONIST") && viewer.zones.length) {
    return { zone: { in: viewer.zones } };
  }
  if (can(viewer, "tables.assign", "tables.manage")) return {};
  if (viewer.scope === "NO_ACCESS") return NOTHING;
  if (viewer.scope === "ASSIGNED_TABLES") {
    return { OR: [{ assignedWaiterId: viewer.userId }, { assignedWaiterId: null }] };
  }
  if (viewer.scope === "ASSIGNED_ZONE" && viewer.assignedZone) {
    return { OR: [{ zone: viewer.assignedZone }, { assignedWaiterId: viewer.userId }] };
  }
  return {};
}

/** Orders follow table scope. Takeaway and delivery orders have no table. */
export function orderScope(viewer: TenantSession): Prisma.OrderWhereInput {
  const tables = tableScope(viewer);
  return Object.keys(tables).length ? { OR: [{ tableId: null }, { table: tables }] } : {};
}

/** The kitchen stations a cook is limited to, or null for every station. */
export function cookStationIds(viewer: TenantSession): string[] | null {
  if (viewer.role !== "KITCHEN" || can(viewer, "kitchen.all_stations")) return null;
  return viewer.stationIds.length ? viewer.stationIds : null;
}

/** A cook's items: their stations', plus any not routed to a station. */
export function stationItemScope(stationIds: string[] | null): Prisma.OrderItemWhereInput {
  return stationIds
    ? { OR: [{ kitchenStationId: { in: stationIds } }, { kitchenStationId: null }] }
    : {};
}
