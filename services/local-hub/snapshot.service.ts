import "server-only";
import { createHash } from "node:crypto";
import { kindOfType, REAL_REQUEST, STAGE_OF_STATUS, type RequestKind, type RequestStage } from "@/lib/cx/service-requests";
import { sumMoney } from "@/lib/finance/money";
import type { Combos } from "@/lib/inventory/rules";
import { round } from "@/lib/inventory/units";
import type { LiveSnapshot, SetupSnapshot } from "@/lib/local-hub/model";
import { describeOptions } from "@/lib/order-options";
import { prisma } from "@/lib/prisma";
import { CLOSED_ORDER_STATUSES } from "@/lib/settlement";
import { cachedFor } from "@/lib/tenant-cache";
import { listStaffAccess, roleAccess } from "@/lib/viewer";
import { cxReady } from "@/services/cx/ready";
import { heldOrders } from "@/services/delivery/kitchen-gate";
import { loadRecipes } from "@/services/inventory/order-stock.service";
import { getSettings, levelsOf } from "@/services/inventory/stock.service";
import { getPosData } from "@/services/pos/catalog.service";

const SOON_HOURS = 4;

/** What goes on in the restaurant right now, for a Hub that may have to carry on alone in a minute. */
export async function liveSnapshot(restaurantId: string, known: string[]): Promise<{ live: LiveSnapshot; closed: { id: string; status: "COMPLETED" | "CANCELLED" }[] }> {
  const cxTables = await cxReady();
  const now = new Date();
  const [held, orders, tables, requests, bookings, settings, drawer, closed] = await Promise.all([
    heldOrders(restaurantId),
    prisma.order.findMany({
      where: { restaurantId, status: { notIn: CLOSED_ORDER_STATUSES }, OR: [{ diningSessionId: null }, { diningSession: { status: "OPEN" } }] },
      orderBy: { createdAt: "asc" }, take: 500,
      include: { table: { select: { number: true } }, approvedBy: { select: { name: true } }, items: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] }, payments: { where: { status: { in: ["SUCCEEDED", "PENDING"] } }, select: { status: true, amount: true } } },
    }),
    prisma.table.findMany({ where: { restaurantId, isActive: true }, include: { assignedWaiter: { select: { name: true } }, activeSession: { select: { guestCount: true, openedAt: true } } } }),
    prisma.serviceRequest.findMany({ where: { restaurantId, status: { in: ["OPEN", "ACKNOWLEDGED"] }, ...REAL_REQUEST }, orderBy: { createdAt: "asc" }, take: 200, include: { ...(cxTables ? { detail: { select: { kind: true, stage: true } } } : {}), handledBy: { select: { name: true } } } }),
    prisma.tableBooking.findMany({ where: { restaurantId, type: "RESERVATION", status: { in: ["WAITING", "CONFIRMED"] }, tableNumber: { not: null }, reservedFor: { gte: new Date(now.getTime() - 3_600_000), lte: new Date(now.getTime() + SOON_HOURS * 3_600_000) } }, orderBy: { reservedFor: "asc" }, select: { tableNumber: true, guestName: true, partySize: true, reservedFor: true } }),
    getSettings(prisma, restaurantId),
    prisma.cashSession.findFirst({ where: { restaurantId, closedAt: null }, select: { cashierName: true } }),
    known.length ? prisma.order.findMany({ where: { restaurantId, id: { in: known }, OR: [{ status: { in: CLOSED_ORDER_STATUSES } }, { diningSession: { status: "CLOSED" } }] }, select: { id: true, status: true } }) : [],
  ]);
  const ingredients = settings.enabled ? await prisma.ingredient.findMany({ where: { restaurantId }, select: { id: true, name: true, baseUnit: true, reserved: true, minimumStock: true, batches: { where: { remaining: { not: 0 } }, select: { remaining: true, expiresAt: true } } } }) : [];

  return {
    live: {
      orders: orders.filter((o) => !held.has(o.id)).map((o) => ({
        id: o.id, cloudId: o.id, orderNumber: o.orderNumber, orderType: o.orderType, tableId: o.tableId, tableNumber: o.table?.number ?? null, guestName: o.guestName, notes: o.notes, status: o.status, createdAt: o.createdAt.toISOString(), readyAt: o.readyAt?.toISOString() ?? null, servedAt: o.servedAt?.toISOString() ?? null,
        total: Number(o.totalAmount), cloudPaid: sumMoney(o.payments.filter((p) => p.status === "SUCCEEDED").map((p) => p.amount)), awaitingReview: o.payments.some((p) => p.status === "PENDING"), fromGuest: Boolean(o.guestKey), takenBy: o.guestKey ? null : o.approvedBy?.name ?? null,
        items: o.items.map((i) => ({ id: i.id, name: i.nameSnapshot, options: describeOptions(i.selectedVariant, i.selectedModifiers), notes: i.notes, quantity: i.quantity, stationId: i.kitchenStationId, status: i.status, startedAt: i.startedAt?.toISOString() ?? null, readyAt: i.readyAt?.toISOString() ?? null })),
      })),
      tables: tables.map((t) => {
        const booking = bookings.find((b) => b.tableNumber === t.number);
        return {
          id: t.id, number: t.number, name: t.name, zone: t.zone, capacity: t.capacity, posX: t.posX, posY: t.posY, rotation: t.rotation, shape: t.shape, isPlaced: t.isPlaced, status: t.status === "AVAILABLE" && orders.some((o) => o.tableId === t.id) ? "OCCUPIED" : t.status,
          waiterId: t.assignedWaiterId, waiterName: t.assignedWaiter?.name ?? null, guests: t.activeSession?.guestCount ?? null, openedAt: t.activeSession?.openedAt.toISOString() ?? null, reservation: booking ? { at: booking.reservedFor!.toISOString(), name: booking.guestName, guests: booking.partySize } : null,
        };
      }),
      requests: requests.map((r) => ({ id: r.id, tableId: r.tableId, kind: (r.detail?.kind as RequestKind | undefined) ?? kindOfType(r.type), stage: (r.detail?.stage as RequestStage | undefined) ?? STAGE_OF_STATUS[r.status], message: r.message, createdAt: r.createdAt.toISOString(), byName: r.handledBy?.name ?? null })),
      stock: ingredients.map((i) => ({ id: i.id, name: i.name, unit: i.baseUnit, available: round(levelsOf(i.batches, now).usable - Number(i.reserved)), minimum: Number(i.minimumStock) })),
      drawerCashier: drawer?.cashierName ?? null,
    },
    closed: closed.map((o) => ({ id: o.id, status: o.status === "CANCELLED" ? "CANCELLED" as const : "COMPLETED" as const })),
  };
}

async function readMenu(restaurantId: string): Promise<Omit<SetupSnapshot, "staff">> {
  const everyone = { ...roleAccess("OWNER"), userId: "", email: "", name: "", authMode: "traditional" as const, restaurantId, restaurantSlug: null, restaurantName: null };
  const [till, stations, routes, recipes, parts, layout] = await Promise.all([
    getPosData(everyone),
    prisma.kitchenStation.findMany({ where: { restaurantId, isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, code: true, color: true } }),
    prisma.menuItem.findMany({ where: { restaurantId, kitchenStationId: { not: null } }, select: { id: true, kitchenStationId: true } }),
    loadRecipes(prisma, restaurantId),
    prisma.comboDealItem.findMany({ where: { comboDeal: { restaurantId } }, select: { comboDealId: true, menuItemId: true, quantity: true } }),
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { floorZonesLayout: true } }),
  ]);
  const combos: Combos = {};
  for (const { comboDealId, ...part } of parts) (combos[comboDealId] ??= []).push(part);
  return {
    // Tables, open bills and held orders belong to the live part; the map key never leaves the cloud.
    till: { ...till, tables: [], holds: [], delivery: till.delivery && { ...till.delivery, map: { tileUrl: "", attribution: "" } } },
    stationOf: Object.fromEntries(routes.map((r) => [r.id, r.kitchenStationId!])), stations,
    recipes, combos, zonesLayout: layout.floorZonesLayout,
  };
}

/** The menu is large and may be a little old. Who may do what is always read fresh. Both are sent only when they differ. */
export async function setupSnapshot(restaurantId: string): Promise<{ hash: string; data: SetupSnapshot }> {
  const [menu, staff] = await Promise.all([cachedFor(restaurantId, "local-hub-menu", 45_000, () => readMenu(restaurantId)), listStaffAccess(restaurantId)]);
  const data = { ...menu, staff: staff.map(({ id, name, access }) => ({ id, name, role: access.role, permissions: access.permissions, scope: access.scope, assignedZone: access.assignedZone, zones: access.zones, stationIds: access.stationIds })) };
  return { hash: createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 32), data };
}
