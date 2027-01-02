import "server-only";
import { REAL_REQUEST } from "@/lib/cx/service-requests";
import { z } from "zod";
import { isOwner } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { readThresholds, thresholdsSchema } from "@/lib/alert-thresholds";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { tableScope } from "@/lib/scope";
import { visitStage } from "@/lib/settlement";
import {
  assignVisitWaiter,
  createJoinCode,
  endVisit,
  ensureSession,
  forceEndVisit,
  mergeVisit,
  removeGuest,
  setVisitDetails,
  splitVisit,
  transferVisit,
} from "@/services/dining-session.service";
import { cxReady } from "@/services/cx/ready";
import { staffOf } from "@/services/organization/access.service";
import { mergeThresholds } from "@/services/cx/settings.service";
import type { TenantSession } from "@/types";

const tableId = z.string().min(1);
const details = {
  guestCount: z.coerce.number().int().min(1).max(200).optional(),
  notes: z.string().trim().max(200).optional(),
};

export const visitActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), tableId, ...details }),
  z.object({ action: z.literal("details"), tableId, ...details }),
  z.object({ action: z.literal("close"), tableId }),
  z.object({ action: z.literal("forceClose"), tableId, reason: z.string().trim().min(5, "Give a reason.").max(200) }),
  z.object({ action: z.literal("transfer"), tableId, targetTableId: tableId }),
  z.object({ action: z.literal("merge"), tableId, targetTableId: tableId }),
  z.object({ action: z.literal("split"), tableId, orderIds: z.array(z.string().min(1)).default([]) }),
  z.object({ action: z.literal("waiter"), tableId, waiterId: z.string().min(1).nullable() }),
  z.object({ action: z.literal("newCode"), tableId }),
  z.object({ action: z.literal("removeGuest"), tableId, orderId: z.string().min(1) }),
]);

export const visitSettingsSchema = z.object({
  mode: z.enum(["OPEN", "CODE", "STAFF"]).optional(),
  sharedTableOrders: z.boolean().optional(),
  alertThresholds: thresholdsSchema.optional(),
});

const MANAGER_ACTIONS = new Set(["forceClose", "waiter"]);

type Viewer = TenantSession & { restaurantId: string };
type VisitAction = z.infer<typeof visitActionSchema>;

const oldest = (dates: Date[]) =>
  dates.length ? new Date(Math.min(...dates.map(Number))).toISOString() : null;

export async function readVisitSettings(restaurantId: string) {
  const restaurant = await prisma.restaurant.findUniqueOrThrow({
    where: { id: restaurantId },
    select: { tableAccessMode: true, sharedTableOrders: true, alertThresholds: true },
  });
  return {
    mode: restaurant.tableAccessMode,
    sharedTableOrders: restaurant.sharedTableOrders,
    alertThresholds: readThresholds(restaurant.alertThresholds),
  };
}

export async function listVisits(viewer: Viewer) {
  const { restaurantId } = viewer;
  const [settings, tables, sessions, waiters] = await Promise.all([
    readVisitSettings(restaurantId),
    prisma.table.findMany({
      where: { restaurantId, isActive: true, ...tableScope(viewer) },
      orderBy: { number: "asc" },
      select: { id: true, number: true, status: true, activeSessionId: true, updatedAt: true },
    }),
    prisma.diningSession.findMany({
      where: { restaurantId, status: "OPEN", tables: { some: tableScope(viewer) } },
      orderBy: { openedAt: "asc" },
      include: {
        tables: {
          select: {
            id: true,
            number: true,
            assignedWaiterId: true,
            serviceRequests: {
              where: { status: { not: "RESOLVED" }, ...REAL_REQUEST },
              select: { type: true, createdAt: true },
            },
          },
        },
        orders: {
          where: { status: { not: "CANCELLED" } },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            orderNumber: true,
            tableId: true,
            guestName: true,
            guestKey: true,
            status: true,
            createdAt: true,
            approvedAt: true,
            totalAmount: true,
            payments: { where: { status: "SUCCEEDED" }, select: { amount: true } },
          },
        },
      },
    }),
    prisma.user.findMany({
      where: { ...(await staffOf(restaurantId)), isActive: true, role: { in: ["WAITER", "MANAGER", "OWNER"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return {
    settings,
    waiters,
    tables: tables.map(({ updatedAt, ...table }) => ({
      ...table,
      cleaningSince: table.status === "NEEDS_CLEANING" ? updatedAt.toISOString() : null,
    })),
    visits: sessions.map((session) => {
      const orders = session.orders.map((order) => ({
        ...order,
        total: Number(order.totalAmount),
        paid: order.payments.reduce((sum, payment) => sum + Number(payment.amount), 0),
      }));
      const requests = session.tables.flatMap((table) => table.serviceRequests);
      const total = orders.reduce((sum, order) => sum + order.total, 0);
      const paid = orders.reduce((sum, order) => sum + order.paid, 0);
      const billRequests = requests.filter((request) => request.type === "BILL");

      return {
        id: session.id,
        openedAt: session.openedAt.toISOString(),
        joinCode: session.joinCode,
        guestCount: session.guestCount,
        notes: session.notes,
        waiterId: session.tables[0]?.assignedWaiterId ?? null,
        tables: session.tables.map(({ id, number }) => ({ id, number })),
        orders: orders.map((order) => ({
          id: order.id,
          orderNumber: order.orderNumber,
          tableId: order.tableId,
          guestName: order.guestName,
          fromGuestPhone: Boolean(order.guestKey),
          status: order.status,
          total: order.total,
        })),
        total,
        paid,
        stage: visitStage(total, paid, billRequests.length > 0),
        waitingSince: {
          request: oldest(requests.filter((r) => r.type !== "BILL").map((r) => r.createdAt)),
          bill: oldest(billRequests.map((r) => r.createdAt)),
          approval: oldest(orders.filter((o) => o.status === "PENDING_APPROVAL").map((o) => o.createdAt)),
          kitchen: oldest(
            orders
              .filter((o) => o.status === "APPROVED" || o.status === "PREPARING")
              .map((o) => o.approvedAt ?? o.createdAt)
          ),
        },
      };
    }),
  };
}

export type VisitOverview = Awaited<ReturnType<typeof listVisits>>;

export async function runVisitAction(viewer: Viewer, input: VisitAction) {
  const { restaurantId, userId } = viewer;
  if (MANAGER_ACTIONS.has(input.action) && !isOwner(viewer.role) && viewer.role !== "MANAGER") {
    throw new ForbiddenError("Only a manager or the owner can do this.");
  }

  const targetId = "targetTableId" in input ? input.targetTableId : undefined;
  const ids = [input.tableId, ...(targetId ? [targetId] : [])];
  const visible = await prisma.table.findMany({
    where: { id: { in: ids }, restaurantId, isActive: true, ...tableScope(viewer) },
    select: { id: true, number: true },
  });
  if (visible.length !== new Set(ids).size) throw new NotFoundError("Table not found.");

  const { mode } = await readVisitSettings(restaurantId);
  await cxReady();

  await prisma.$transaction(async (tx) => {
    switch (input.action) {
      case "open":
        await ensureSession(tx, { restaurantId, tableId: input.tableId, mode, openedById: userId });
        await setVisitDetails(tx, restaurantId, input.tableId, input);
        break;
      case "details":
        await setVisitDetails(tx, restaurantId, input.tableId, input);
        break;
      case "close":
        await endVisit(tx, restaurantId, input.tableId);
        break;
      case "forceClose":
        await forceEndVisit(tx, restaurantId, input.tableId, input.reason);
        break;
      case "transfer":
        await transferVisit(tx, restaurantId, input.tableId, input.targetTableId);
        break;
      case "merge":
        await mergeVisit(tx, restaurantId, input.tableId, input.targetTableId, mode);
        break;
      case "split":
        await splitVisit(tx, restaurantId, input.tableId, input.orderIds, mode);
        break;
      case "waiter":
        await assignVisitWaiter(tx, restaurantId, input.tableId, input.waiterId);
        break;
      case "newCode":
        await tx.diningSession.updateMany({
          where: { restaurantId, status: "OPEN", tables: { some: { id: input.tableId } } },
          data: { joinCode: createJoinCode() },
        });
        break;
      case "removeGuest":
        await removeGuest(tx, restaurantId, input.tableId, input.orderId);
        break;
      default:
        throw new AppError("Unknown table action.");
    }

    const numberOf = (id: string) => visible.find((table) => table.id === id)?.number;
    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action:
        `Table visit: ${input.action} table ${numberOf(input.tableId)}` +
        (targetId ? ` → ${numberOf(targetId)}` : "") +
        (input.action === "forceClose" ? ` (${input.reason})` : ""),
      entityType: "Table",
      entityId: input.tableId,
    });
  });
}

export async function saveVisitSettings(viewer: Viewer, input: z.infer<typeof visitSettingsSchema>) {
  const { restaurantId } = viewer;
  await prisma.$transaction(async (tx) => {
    await tx.restaurant.update({
      where: { id: restaurantId },
      data: {
        tableAccessMode: input.mode,
        sharedTableOrders: input.sharedTableOrders,
      },
    });
    if (input.alertThresholds) await mergeThresholds(tx, restaurantId, () => input.alertThresholds!);
    if (input.mode === "CODE") {
      const open = await tx.diningSession.findMany({
        where: { restaurantId, status: "OPEN", joinCode: null },
        select: { id: true },
      });
      for (const { id } of open) {
        await tx.diningSession.update({ where: { id }, data: { joinCode: createJoinCode() } });
      }
    }
    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId: viewer.userId,
      action: "Changed table session and QR security settings",
      entityType: "Restaurant",
      entityId: restaurantId,
    });
  });
}
