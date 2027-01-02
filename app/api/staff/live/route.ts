import { connection, NextResponse } from "next/server";
import { contactEmail, parseWorkProfile } from "@/lib/employee";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { staffOf } from "@/services/organization/access.service";
import { requireApiPermission } from "@/lib/tenant";

export async function GET() {
  await connection();
  try {
    const session = await requireApiPermission("staff.view");

    const [users, activeShifts, assignedTables] = await Promise.all([
      prisma.user.findMany({
        where: await staffOf(session.restaurantId),
        orderBy: [{ isActive: "desc" }, { role: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          assignedZone: true,
          workProfile: true,
          lastLoginAt: true,
          assignedStation: { select: { name: true, code: true } },
          customRole: { select: { name: true, color: true } },
        },
      }),
      prisma.staffShift.findMany({
        where: { restaurantId: session.restaurantId, clockOutAt: null },
        select: { userId: true, clockInAt: true },
      }),
      prisma.table.findMany({
        where: {
          restaurantId: session.restaurantId,
          isActive: true,
          assignedWaiterId: { not: null },
        },
        select: { assignedWaiterId: true, number: true, zone: true },
      }),
    ]);

    const shiftByUser = new Map(
      activeShifts.map((s) => [s.userId, s.clockInAt.toISOString()])
    );
    const tablesByUser = new Map<string, string[]>();
    for (const t of assignedTables) {
      if (!t.assignedWaiterId) continue;
      const list = tablesByUser.get(t.assignedWaiterId) ?? [];
      list.push(t.number);
      tablesByUser.set(t.assignedWaiterId, list);
    }

    const nowMs = Date.now();
    const staff = users.map((u) => {
      const clockInAt = shiftByUser.get(u.id) ?? null;
      const durationMinutes = clockInAt
        ? Math.max(0, Math.floor((nowMs - new Date(clockInAt).getTime()) / 60000))
        : null;
      return {
        id: u.id,
        name: u.name,
        email: contactEmail(u.email),
        role: u.role,
        customRoleName: u.customRole?.name ?? null,
        customRoleColor: u.customRole?.color ?? null,
        isActive: u.isActive,
        onShift: Boolean(clockInAt),
        clockInAt,
        durationMinutes,
        assignment:
          u.assignedStation?.name ??
          (parseWorkProfile(u.workProfile).zones.join(", ") || u.assignedZone) ??
          (tablesByUser.get(u.id)?.length
            ? `Tables: ${tablesByUser.get(u.id)!.join(", ")}`
            : "Unassigned"),
        lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      };
    });

    return NextResponse.json({
      staff,
      summary: {
        total: staff.length,
        onShift: staff.filter((s) => s.onShift).length,
        active: staff.filter((s) => s.isActive).length,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
