import "server-only";
import { REAL_REQUEST } from "@/lib/cx/service-requests";
import { can } from "@/lib/access";
import { notHeld } from "@/services/delivery/kitchen-gate";
import { prisma } from "@/lib/prisma";
import { cookStationIds, orderScope, stationItemScope, tableScope } from "@/lib/scope";
import type { TenantSession } from "@/types";

type Viewer = TenantSession & { restaurantId: string };

/** Counts of the viewer's own queue, each gated by the permission behind it. */
export async function ownWork(viewer: Viewer) {
  const { restaurantId } = viewer;
  const items = stationItemScope(cookStationIds(viewer));
  const orders = async (status: ("APPROVED" | "PREPARING" | "READY")[]) =>
    prisma.order.count({
      where: { restaurantId, status: { in: status }, ...(await notHeld()), items: { some: items }, ...orderScope(viewer) },
    });

  const queues: [boolean, string, () => Promise<number>][] = [
    [can(viewer, "kitchen.cook"), "Tickets to cook", () => orders(["APPROVED", "PREPARING"])],
    [can(viewer, "orders.serve"), "Ready to serve", () => orders(["READY"])],
    [
      can(viewer, "orders.serve"),
      "Guest requests",
      () =>
        prisma.serviceRequest.count({
          where: { restaurantId, status: { in: ["OPEN", "ACKNOWLEDGED"] }, table: tableScope(viewer), ...REAL_REQUEST },
        }),
    ],
    [
      can(viewer, "tables.clean"),
      "Tables to clean",
      () => prisma.table.count({ where: { restaurantId, isActive: true, status: "NEEDS_CLEANING" } }),
    ],
    [
      can(viewer, "reservations.view"),
      "Guests waiting",
      () => prisma.tableBooking.count({ where: { restaurantId, status: "WAITING" } }),
    ],
    [
      can(viewer, "delivery.rider_only") && !!viewer.riderCode,
      "My deliveries",
      () =>
        prisma.delivery.count({
          where: {
            restaurantId,
            rider: { riderCode: viewer.riderCode! },
            status: { in: ["ASSIGNED", "PICKED_UP", "ON_THE_WAY"] },
          },
        }),
    ],
  ];

  return Promise.all(
    queues
      .filter(([allowed]) => allowed)
      .map(async ([, label, count]) => ({ label, value: String(await count()) }))
  );
}
