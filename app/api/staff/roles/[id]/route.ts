import { NextRequest, NextResponse } from "next/server";
import { recordStaffActivitySafe } from "@/lib/activity";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { updateCustomRoleSchema } from "@/lib/validations/roles";
import { requireTenantApiSession } from "@/lib/tenant";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER"]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateCustomRoleSchema.parse(body);

    const existing = await prisma.customRole.findFirst({
      where: { id, restaurantId: session.restaurantId },
    });
    if (!existing) {
      throw new NotFoundError("Custom role not found.");
    }

    // Members follow their custom role, so a new base role moves them with it.
    const [updated] = await prisma.$transaction([
      prisma.customRole.update({ where: { id }, data: parsed }),
      ...(parsed.baseRole
        ? [prisma.user.updateMany({ where: { customRoleId: id }, data: { role: parsed.baseRole } })]
        : []),
    ]);

    await recordStaffActivitySafe(prisma, {
      restaurantId: session.restaurantId,
      userId: session.userId,
      action: `Updated custom role "${updated.name}"`,
      entityType: "CustomRole",
      entityId: updated.id,
    });

    return NextResponse.json({ role: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER"]);
    const { id } = await context.params;

    const existing = await prisma.customRole.findFirst({
      where: { id, restaurantId: session.restaurantId },
    });
    if (!existing) {
      throw new NotFoundError("Custom role not found.");
    }

    await prisma.customRole.delete({ where: { id } });

    await recordStaffActivitySafe(prisma, {
      restaurantId: session.restaurantId,
      userId: session.userId,
      action: `Deleted custom role "${existing.name}"`,
      entityType: "CustomRole",
      entityId: existing.id,
    });

    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
