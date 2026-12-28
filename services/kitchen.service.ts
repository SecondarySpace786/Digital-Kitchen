import "server-only";
import { recordStaffActivitySafe } from "@/lib/activity";
import { prisma } from "@/lib/prisma";
import { ConflictError, NotFoundError } from "@/lib/errors";
import type { KitchenStationInput } from "@/lib/validations/restaurant";

/**
 * Lists all kitchen stations belonging to a restaurant tenant.
 */
export async function listKitchenStations(restaurantId: string) {
  return prisma.kitchenStation.findMany({
    where: { restaurantId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      _count: {
        select: {
          menuItems: true,
          staff: true,
        },
      },
    },
  });
}

/**
 * Creates a new kitchen station within the tenant workspace.
 */
export async function createKitchenStation(
  restaurantId: string,
  userId: string,
  input: KitchenStationInput
) {
  const existing = await prisma.kitchenStation.findUnique({
    where: {
      restaurantId_code: {
        restaurantId,
        code: input.code,
      },
    },
  });

  if (existing) {
    throw new ConflictError(`Station code "${input.code}" already exists.`, {
      code: ["This station code is already in use."],
    });
  }

  return prisma.$transaction(async (tx) => {
    const station = await tx.kitchenStation.create({
      data: {
        restaurantId,
        name: input.name,
        code: input.code,
        color: input.color,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
      },
      include: {
        _count: { select: { menuItems: true, staff: true } },
      },
    });

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Created kitchen station "${station.name}" (${station.code})`,
      entityType: "KitchenStation",
      entityId: station.id,
    });

    return station;
  });
}

/**
 * Updates an existing tenant-owned kitchen station.
 */
export async function updateKitchenStation(
  restaurantId: string,
  stationId: string,
  userId: string,
  input: KitchenStationInput
) {
  const existing = await prisma.kitchenStation.findFirst({
    where: { id: stationId, restaurantId },
  });

  if (!existing) {
    throw new NotFoundError("Kitchen station not found.");
  }

  if (input.code !== existing.code) {
    const conflict = await prisma.kitchenStation.findUnique({
      where: {
        restaurantId_code: { restaurantId, code: input.code },
      },
    });
    if (conflict) {
      throw new ConflictError(`Station code "${input.code}" already exists.`, {
        code: ["This station code is already in use."],
      });
    }
  }

  return prisma.$transaction(async (tx) => {
    const station = await tx.kitchenStation.update({
      where: { id: stationId },
      data: {
        name: input.name,
        code: input.code,
        color: input.color,
        sortOrder: input.sortOrder,
        isActive: input.isActive,
      },
      include: {
        _count: { select: { menuItems: true, staff: true } },
      },
    });

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Updated kitchen station "${station.name}"`,
      entityType: "KitchenStation",
      entityId: station.id,
    });

    return station;
  });
}

/**
 * Deletes a kitchen station belonging to the tenant.
 */
export async function deleteKitchenStation(
  restaurantId: string,
  stationId: string,
  userId: string
) {
  const existing = await prisma.kitchenStation.findFirst({
    where: { id: stationId, restaurantId },
  });

  if (!existing) {
    throw new NotFoundError("Kitchen station not found.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.kitchenStation.delete({
      where: { id: stationId },
    });

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId,
      action: `Deleted kitchen station "${existing.name}"`,
      entityType: "KitchenStation",
      entityId: stationId,
    });
  });

  return { deleted: true };
}
