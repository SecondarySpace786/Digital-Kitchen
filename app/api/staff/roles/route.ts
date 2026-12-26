import { connection, NextRequest, NextResponse } from "next/server";
import { recordStaffActivitySafe } from "@/lib/activity";
import { ConflictError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { defaultScope } from "@/lib/access";
import { createCustomRoleSchema } from "@/lib/validations/roles";
import { requireApiPermission, requireTenantApiSession } from "@/lib/tenant";

export async function GET() {
  await connection();
  try {
    const session = await requireApiPermission("staff.view");
    const roles = await prisma.customRole.findMany({
      where: { restaurantId: session.restaurantId },
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { users: true } },
      },
    });
    return NextResponse.json({ roles });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER"]);
    const body = await request.json();
    const parsed = createCustomRoleSchema.parse(body);

    const existing = await prisma.customRole.findUnique({
      where: {
        restaurantId_name: {
          restaurantId: session.restaurantId,
          name: parsed.name,
        },
      },
    });
    if (existing) {
      throw new ConflictError("A custom role with this name already exists.");
    }

    const role = await prisma.customRole.create({
      data: {
        restaurantId: session.restaurantId,
        name: parsed.name,
        description: parsed.description || null,
        baseRole: parsed.baseRole,
        color: parsed.color || "#d97706",
        icon: "Shield",
        scope: parsed.scope ?? defaultScope(parsed.baseRole),
        permissions: parsed.permissions ?? {},
      },
    });

    await recordStaffActivitySafe(prisma, {
      restaurantId: session.restaurantId,
      userId: session.userId,
      action: `Created custom role "${role.name}"`,
      entityType: "CustomRole",
      entityId: role.id,
    });

    return NextResponse.json({ role }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
