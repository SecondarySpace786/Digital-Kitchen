import "server-only";
import { logError } from "@/lib/log";
import type { DeliveryStatus } from "@prisma/client";
import { can, canVisit } from "@/lib/access";
import { ConflictError } from "@/lib/errors";
import { cleanFavourites } from "@/lib/navigation/favourites";
import type { NavBadges } from "@/lib/navigation/badges";
import { visibleNav } from "@/lib/navigation/items";
import { notHeld } from "@/services/delivery/kitchen-gate";
import { prisma } from "@/lib/prisma";
import { cookStationIds, orderScope, stationItemScope } from "@/lib/scope";
import type { TenantSession } from "@/types";

type Viewer = TenantSession & { restaurantId: string };

const isMissingTable = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "P2021";

const allowedHrefs = (viewer: TenantSession) => new Set(visibleNav(viewer).map((item) => item.href));

/** Null when favourites cannot be stored on the server, so the browser keeps them instead. */
export async function readFavourites(viewer: TenantSession): Promise<string[] | null> {
  if (!viewer.restaurantId) return null;
  try {
    const user = await prisma.user.findUnique({
      where: { id: viewer.userId },
      select: { navPreferences: { where: { restaurantId: viewer.restaurantId }, select: { favourites: true } } },
    });
    return user && cleanFavourites(user.navPreferences[0]?.favourites ?? [], allowedHrefs(viewer));
  } catch (error) {
    if (!isMissingTable(error)) logError("NAV_FAVOURITES", error);
    return null;
  }
}

export async function saveFavourites(viewer: Viewer, requested: string[]): Promise<string[]> {
  const favourites = cleanFavourites(requested, allowedHrefs(viewer));
  const key = { userId: viewer.userId, restaurantId: viewer.restaurantId };
  try {
    await prisma.navigationPreference.upsert({
      where: { userId_restaurantId: key },
      create: { ...key, favourites },
      update: { favourites },
    });
  } catch (error) {
    if (isMissingTable(error)) throw new ConflictError("Favourites cannot be saved to your account yet. They stay in this browser.");
    throw error;
  }
  return favourites;
}

const ACTIVE_DELIVERIES: DeliveryStatus[] = ["PENDING", "PREPARING", "READY_FOR_PICKUP", "ASSIGNED", "PICKED_UP", "ON_THE_WAY"];

/** Bills that were served but not fully paid, plus guest payments waiting to be confirmed. */
async function outstandingBills(viewer: Viewer) {
  const scope = orderScope(viewer);
  const [served, reported] = await Promise.all([
    prisma.order.findMany({ where: { restaurantId: viewer.restaurantId, status: "SERVED", ...scope }, select: { id: true, totalAmount: true } }),
    prisma.payment.findMany({
      where: { restaurantId: viewer.restaurantId, status: "PENDING", provider: "GUEST_SELF_PAY", order: scope },
      select: { orderId: true },
    }),
  ]);
  const paid = await prisma.payment.groupBy({
    by: ["orderId"], where: { orderId: { in: served.map((o) => o.id) }, status: "SUCCEEDED" }, _sum: { amount: true },
  });
  const paidFor = new Map(paid.map((p) => [p.orderId, Number(p._sum.amount ?? 0)]));
  const unpaid = served.filter((o) => (paidFor.get(o.id) ?? 0) < Number(o.totalAmount) - 0.005);
  return new Set([...unpaid.map((o) => o.id), ...reported.map((p) => p.orderId)]).size;
}

/** Active ingredients at or below their minimum, counting each one once. */
async function shortIngredients(restaurantId: string) {
  // Stock stays usable through its expiry date.
  const usable = { OR: [{ expiresAt: null }, { expiresAt: { gte: new Date(new Date().setUTCHours(0, 0, 0, 0)) } }] };
  const [ingredients, stock] = await Promise.all([
    prisma.ingredient.findMany({ where: { restaurantId, isActive: true }, select: { id: true, minimumStock: true, reserved: true } }),
    prisma.ingredientBatch.groupBy({ by: ["ingredientId"], where: { restaurantId, ...usable }, _sum: { remaining: true } }),
  ]);
  const onHand = new Map(stock.map((row) => [row.ingredientId, Number(row._sum.remaining ?? 0)]));
  return ingredients.filter((i) => {
    const available = (onHand.get(i.id) ?? 0) - Number(i.reserved);
    return available <= 0 || available <= Number(i.minimumStock);
  }).length;
}

/** Live counts for the pages this person can open, within the records they may see. */
export async function navBadges(viewer: Viewer): Promise<NavBadges> {
  const { restaurantId } = viewer;
  const counters: Record<string, false | (() => Promise<number>)> = {
    "/dashboard/orders": can(viewer, "orders.approve") && (() =>
      prisma.order.count({ where: { restaurantId, status: "PENDING_APPROVAL", ...orderScope(viewer) } })),
    "/dashboard/kitchen": async () => {
      const stations = cookStationIds(viewer);
      return prisma.order.count({
        where: {
          restaurantId, status: { in: ["APPROVED", "PREPARING"] }, ...(await notHeld()),
          ...(stations ? { items: { some: stationItemScope(stations) } } : {}),
        },
      });
    },
    "/dashboard/delivery": () => prisma.delivery.count({ where: { restaurantId, status: { in: ACTIVE_DELIVERIES } } }),
    "/dashboard/bookings": () => prisma.tableBooking.count({ where: { restaurantId, status: "WAITING" } }),
    "/dashboard/payments": () => outstandingBills(viewer),
    "/dashboard/inventory/ingredients": () => shortIngredients(restaurantId),
    "/dashboard/finance/expenses": can(viewer, "finance.approve") && (() =>
      prisma.expense.count({ where: { restaurantId, status: "PENDING_APPROVAL" } })),
  };

  const counts = await Promise.all(
    Object.entries(counters).map(async ([href, count]) => {
      if (!count || !canVisit(viewer, href)) return [href, 0] as const;
      // One failing count, such as a table that is not installed yet, must not hide the others.
      return [href, await count().catch(() => 0)] as const;
    }),
  );
  return Object.fromEntries(counts.filter(([, count]) => count > 0));
}
