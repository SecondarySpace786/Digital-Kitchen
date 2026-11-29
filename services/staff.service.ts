import bcrypt from "bcryptjs";
import { recordStaffActivitySafe } from "@/lib/activity";
import { prisma } from "@/lib/prisma";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import type {
  CreateStaffInput,
  UpdateStaffInput,
} from "@/lib/validations/restaurant";

export async function listStaffMembers(restaurantId: string) {
  return prisma.user.findMany({
    where: { restaurantId },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      phone: true,
      isActive: true,
      assignedStationId: true,
      assignedStation: {
        select: { id: true, name: true, code: true },
      },
      lastLoginAt: true,
      createdAt: true,
    },
  });
}

export async function createStaffMember(
  restaurantId: string,
  actorUserId: string,
  input: CreateStaffInput
) {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existing) {
    throw new ConflictError("An account with this email already exists.", {
      email: ["This email is already registered."],
    });
  }

  if (input.assignedStationId) {
    const station = await prisma.kitchenStation.findFirst({
      where: { id: input.assignedStationId, restaurantId },
      select: { id: true },
    });
    if (!station) {
      throw new NotFoundError("Selected kitchen station not found.");
    }
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  return prisma.$transaction(async (tx) => {
    const member = await tx.user.create({
      data: {
        restaurantId,
        name: input.name,
        email: input.email,
        passwordHash,
        role: input.role,
        phone: input.phone || null,
        assignedStationId:
          input.role === "KITCHEN" ? input.assignedStationId || null : null,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        isActive: true,
        assignedStationId: true,
        assignedStation: {
          select: { id: true, name: true, code: true },
        },
        lastLoginAt: true,
        createdAt: true,
      },
    });

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId: actorUserId,
      action: `Added ${member.role.toLowerCase()} "${member.name}"`,
      entityType: "User",
      entityId: member.id,
    });

    return member;
  });
}

export async function updateStaffMember(
  restaurantId: string,
  targetUserId: string,
  actorUserId: string,
  input: UpdateStaffInput
) {
  const target = await prisma.user.findFirst({
    where: { id: targetUserId, restaurantId },
  });
  if (!target) {
    throw new NotFoundError("Staff member not found.");
  }

  if (target.role === "OWNER") {
    const activeOwners = await prisma.user.count({
      where: { restaurantId, role: "OWNER", isActive: true },
    });
    const demotingOwner = input.role && input.role !== "OWNER";
    const disablingOwner = input.isActive === false;
    if ((demotingOwner || disablingOwner) && activeOwners <= 1) {
      throw new AppError(
        "The restaurant must keep at least one active owner.",
        400,
        "LAST_OWNER_PROTECTED"
      );
    }
  }

  if (input.assignedStationId) {
    const station = await prisma.kitchenStation.findFirst({
      where: { id: input.assignedStationId, restaurantId },
      select: { id: true },
    });
    if (!station) {
      throw new NotFoundError("Selected kitchen station not found.");
    }
  }

  return prisma.$transaction(async (tx) => {
    const member = await tx.user.update({
      where: { id: targetUserId },
      data: {
        name: input.name ?? target.name,
        role: input.role ?? target.role,
        phone: input.phone !== undefined ? input.phone || null : target.phone,
        assignedStationId:
          input.assignedStationId !== undefined
            ? input.assignedStationId || null
            : target.assignedStationId,
        isActive:
          input.isActive !== undefined ? input.isActive : target.isActive,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        isActive: true,
        assignedStationId: true,
        assignedStation: {
          select: { id: true, name: true, code: true },
        },
        lastLoginAt: true,
        createdAt: true,
      },
    });

    await recordStaffActivitySafe(tx, {
      restaurantId,
      userId: actorUserId,
      action: `Updated staff member "${member.name}"`,
      entityType: "User",
      entityId: member.id,
    });

    return member;
  });
}
