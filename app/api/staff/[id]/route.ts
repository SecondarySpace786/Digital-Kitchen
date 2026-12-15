import { NextRequest, NextResponse } from "next/server";
import { ForbiddenError, handleApiError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";
import { updateStaffSchema } from "@/lib/validations/restaurant";
import { updateStaffMember } from "@/services/staff.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateStaffSchema.parse(body);
    const member = await updateStaffMember(
      session.restaurantId,
      id,
      session.userId,
      parsed
    );
    return NextResponse.json({ member });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { id } = await context.params;
    if (id === session.userId) {
      throw new ForbiddenError("You cannot delete your own account.");
    }
    const existing = await prisma.user.findFirst({
      where: { id, restaurantId: session.restaurantId },
      select: { id: true, role: true, name: true },
    });
    if (!existing) {
      throw new NotFoundError("Staff member not found.");
    }
    if (existing.role === "OWNER") {
      throw new ForbiddenError("Owner account cannot be deleted.");
    }
    await prisma.user.delete({ where: { id } });
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
