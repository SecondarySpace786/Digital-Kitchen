import "server-only";
import crypto from "node:crypto";
import { recordStaffActivitySafe } from "@/lib/activity";
import { prisma } from "@/lib/prisma";
import { staffOf } from "@/services/organization/access.service";
import { endVisit, ensureSession } from "@/services/dining-session.service";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { canSetTableStatus } from "@/lib/access";
import { isTableName } from "@/lib/order-place";
import { tableScope } from "@/lib/scope";
import type { TableStatus } from "@prisma/client";
import type { TenantSession } from "@/types";
import type { FloorLayoutSaveInput, TableInput } from "@/lib/validations/restaurant";

function requireTableName(number: string) {
  if (isTableName(number)) return;
  const message = "This name is for orders without a table. Please give the table its own number.";
  throw new AppError(message, 422, "VALIDATION_ERROR", { number: [message] });
}

function generateQrToken() {
  return `tbl_${crypto.randomBytes(8).toString("hex")}`;
}

export async function listTables(restaurantId: string, viewer?: TenantSession) {
  return prisma.table.findMany({
    where: { restaurantId, isActive: true, ...(viewer ? tableScope(viewer) : {}) },
    orderBy: [{ zone: "asc" }, { number: "asc" }],
    include: {
      assignedWaiter: {
        select: { id: true, name: true, role: true },
      },
    },
  });
}

async function assertWaiterBelongsToTenant(
  restaurantId: string,
  waiterId?: string
) {
  if (!waiterId) return;
  const waiter = await prisma.user.findFirst({
    where: { id: waiterId, isActive: true, ...(await staffOf(restaurantId)) },
    select: { id: true },
  });
  if (!waiter) {
    throw new NotFoundError("Selected waiter does not belong to this restaurant.");
  }
}

export async function createTable(
  restaurantId: string,
  userId: string,
  input: TableInput
) {
  requireTableName(input.number);
  const existing = await prisma.table.findUnique({
    where: {
      restaurantId_number: {
        restaurantId,
        number: input.number,
      },
    },
  });

  if (existing && existing.isActive) {
    throw new ConflictError(`Table "${input.number}" already exists.`, {
      number: ["This table number is already in use."],
    });
  }

  await assertWaiterBelongsToTenant(
    restaurantId,
    input.assignedWaiterId || undefined
  );

  return prisma.$transaction(async (tx) => {
    const table = existing
      ? await tx.table.update({
          where: { id: existing.id },
          data: {
            name: input.name || null,
            capacity: input.capacity,
            zone: input.zone,
            status: input.status,
            assignedWaiterId: input.assignedWaiterId || null,
            shape: input.shape ?? "ROUND",
            posX: input.posX ?? 0,
            posY: input.posY ?? 0,
            rotation: input.rotation ?? 0,
            isPlaced: input.isPlaced ?? true,
            isActive: true,
            qrCodeToken: generateQrToken(),
          },
          include: {
            assignedWaiter: { select: { id: true, name: true, role: true } },
          },
        })
      : await tx.table.create({
          data: {
            restaurantId,
            number: input.number,
            name: input.name || null,
            capacity: input.capacity,
            zone: input.zone,
            status: input.status,
            assignedWaiterId: input.assignedWaiterId || null,
            shape: input.shape ?? "ROUND",
            posX: input.posX ?? 0,
            posY: input.posY ?? 0,
            rotation: input.rotation ?? 0,
            isPlaced: input.isPlaced ?? true,
            qrCodeToken: generateQrToken(),
          },
          include: {
            assignedWaiter: { select: { id: true, name: true, role: true } },
          },
        });

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Added table ${table.number} (${table.zone})`,
      entityType: "Table",
      entityId: table.id,
    });

    return table;
  });
}

export async function updateTable(
  restaurantId: string,
  tableId: string,
  userId: string,
  input: TableInput
) {
  const existing = await prisma.table.findFirst({
    where: { id: tableId, restaurantId, isActive: true },
  });
  if (!existing) {
    throw new NotFoundError("Table not found.");
  }

  if (input.number !== existing.number) {
    requireTableName(input.number);
    const conflict = await prisma.table.findUnique({
      where: {
        restaurantId_number: { restaurantId, number: input.number },
      },
    });
    if (conflict && conflict.isActive) {
      throw new ConflictError(`Table "${input.number}" already exists.`, {
        number: ["This table number is already in use."],
      });
    }
  }

  await assertWaiterBelongsToTenant(
    restaurantId,
    input.assignedWaiterId || undefined
  );

  return prisma.$transaction(async (tx) => {
    const [now] = await tx.$queryRaw<{ activeSessionId: string | null }[]>`SELECT "activeSessionId" FROM "Table" WHERE "id" = ${tableId} FOR UPDATE`;
    const table = await tx.table.update({
      where: { id: tableId },
      data: {
        number: input.number,
        name: input.name || null,
        capacity: input.capacity,
        zone: input.zone,
        // Guests may have sat down since the form was opened; their visit decides the status.
        ...(now?.activeSessionId ? {} : { status: input.status }),
        assignedWaiterId: input.assignedWaiterId || null,
        ...(input.shape !== undefined ? { shape: input.shape } : {}),
        ...(input.posX !== undefined ? { posX: input.posX } : {}),
        ...(input.posY !== undefined ? { posY: input.posY } : {}),
        ...(input.rotation !== undefined ? { rotation: input.rotation } : {}),
        ...(input.isPlaced !== undefined ? { isPlaced: input.isPlaced } : {}),
      },
      include: {
        assignedWaiter: { select: { id: true, name: true, role: true } },
      },
    });

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Updated table ${table.number}`,
      entityType: "Table",
      entityId: table.id,
    });

    return table;
  });
}

export async function regenerateTableQr(
  restaurantId: string,
  tableId: string,
  userId: string
) {
  const existing = await prisma.table.findFirst({
    where: { id: tableId, restaurantId, isActive: true },
  });
  if (!existing) {
    throw new NotFoundError("Table not found.");
  }

  return prisma.$transaction(async (tx) => {
    const table = await tx.table.update({
      where: { id: tableId },
      data: { qrCodeToken: generateQrToken() },
      include: {
        assignedWaiter: { select: { id: true, name: true, role: true } },
      },
    });

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Regenerated QR code for table ${table.number}`,
      entityType: "Table",
      entityId: table.id,
    });

    return table;
  });
}

export async function deleteTable(
  restaurantId: string,
  tableId: string,
  userId: string
) {
  const existing = await prisma.table.findFirst({
    where: { id: tableId, restaurantId, isActive: true },
    include: { _count: { select: { orders: true } } },
  });
  if (!existing) {
    throw new NotFoundError("Table not found.");
  }

  await prisma.$transaction(async (tx) => {
    if (existing._count.orders > 0) {
      await tx.table.update({
        where: { id: tableId },
        data: { isActive: false },
      });
    } else {
      await tx.table.delete({ where: { id: tableId } });
    }

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Removed table ${existing.number}`,
      entityType: "Table",
      entityId: tableId,
    });
  });

  if (existing._count.orders > 0) {
    return { archived: true };
  }
  return { deleted: true };
}

export function getTableQrPath(restaurantSlug: string, qrCodeToken: string) {
  if (!restaurantSlug || !qrCodeToken) {
    throw new AppError("Invalid restaurant slug or QR token.", 400);
  }
  return `/r/${restaurantSlug}/t/${qrCodeToken}`;
}

export async function getFloorZonesLayout(restaurantId: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { floorZonesLayout: true },
  });
  return Array.isArray(restaurant?.floorZonesLayout)
    ? restaurant.floorZonesLayout
    : null;
}

export async function saveFloorPlanLayout(
  restaurantId: string,
  userId: string,
  input: FloorLayoutSaveInput
) {
  const ownedTables = await prisma.table.findMany({
    where: { restaurantId, isActive: true },
    select: { id: true },
  });
  const ownedIds = new Set(ownedTables.map((t) => t.id));

  await prisma.$transaction(async (tx) => {
    await tx.restaurant.update({
      where: { id: restaurantId },
      data: { floorZonesLayout: input.zones },
    });

    for (const item of input.tables) {
      if (!ownedIds.has(item.id)) continue;
      await tx.table.update({
        where: { id: item.id },
        data: {
          posX: item.posX,
          posY: item.posY,
          rotation: item.rotation,
          shape: item.shape,
          isPlaced: item.isPlaced,
          ...(item.zone ? { zone: item.zone } : {}),
        },
      });
    }

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Saved 2D floor plan layout (${input.tables.length} tables, ${input.zones.length} zones)`,
      entityType: "Restaurant",
      entityId: restaurantId,
    });
  });

  return { saved: true };
}

/** Floor staff change a table's status without touching its setup. */
export async function updateTableStatus(
  viewer: TenantSession & { restaurantId: string },
  tableId: string,
  status: TableStatus,
  /** When it happened, if this is recorded later. */
  at?: Date
) {
  const existing = await prisma.table.findFirst({
    where: {
      id: tableId,
      restaurantId: viewer.restaurantId,
      isActive: true,
      ...tableScope(viewer),
    },
  });
  if (!existing) {
    throw new NotFoundError("Table not found.");
  }
  if (!canSetTableStatus(viewer, existing.status, status)) {
    throw new ForbiddenError("Your role cannot make this status change.");
  }
  if (existing.status === status) return existing;

  return prisma.$transaction(async (tx) => {
    const [now] = await tx.$queryRaw<{ status: TableStatus; activeSessionId: string | null }[]>`
      SELECT "status", "activeSessionId" FROM "Table" WHERE "id" = ${tableId} FOR UPDATE`;
    if (now.status !== existing.status) throw new ConflictError(`Table ${existing.number} was just changed by someone else. Look again before you continue.`);
    // Seating a table starts its visit; clearing it ends the visit.
    if (status === "OCCUPIED") {
      const { tableAccessMode } = await tx.restaurant.findUniqueOrThrow({
        where: { id: viewer.restaurantId },
        select: { tableAccessMode: true },
      });
      await ensureSession(tx, {
        restaurantId: viewer.restaurantId,
        tableId,
        mode: tableAccessMode,
        openedById: viewer.userId,
        openedAt: at,
      });
    } else if (status !== "RESERVED" && now.activeSessionId) {
      await endVisit(tx, viewer.restaurantId, tableId);
    }
    const table = await tx.table.update({ where: { id: tableId }, data: { status } });
    await recordStaffActivitySafe(tx, {
      restaurantId: viewer.restaurantId,
      userId: viewer.userId,
      action: `Marked table ${table.number} ${status.toLowerCase().replaceAll("_", " ")}`,
      entityType: "Table",
      entityId: tableId,
    });
    return table;
  });
}
