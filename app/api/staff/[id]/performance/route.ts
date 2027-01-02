import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { staffOf } from "@/services/organization/access.service";
import { requireApiPermission } from "@/lib/tenant";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  try {
    const session = await requireApiPermission("staff.view");
    const { id } = await context.params;

    const [member, restaurant] = await Promise.all([
      prisma.user.findFirst({
        where: { id, ...(await staffOf(session.restaurantId, { floor: false })) },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          assignedStation: { select: { name: true, code: true } },
        },
      }),
      prisma.restaurant.findUnique({
        where: { id: session.restaurantId },
        select: { currency: true },
      }),
    ]);

    if (!member) {
      throw new NotFoundError("Staff member not found.");
    }

    const [ordersAgg, distinctTables, shiftsAgg, recentLogs] = await Promise.all([
      prisma.order.aggregate({
        where: {
          restaurantId: session.restaurantId,
          approvedById: id,
          status: { not: "CANCELLED" },
        },
        _count: { id: true },
        _sum: { totalAmount: true },
      }),
      prisma.order.findMany({
        where: {
          restaurantId: session.restaurantId,
          approvedById: id,
          tableId: { not: null },
        },
        select: { tableId: true },
        distinct: ["tableId"],
      }),
      prisma.staffShift.aggregate({
        where: { restaurantId: session.restaurantId, userId: id },
        _count: { id: true },
        _sum: { totalMinutes: true },
      }),
      prisma.staffActivityLog.findMany({
        where: { restaurantId: session.restaurantId, userId: id },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          action: true,
          entityType: true,
          createdAt: true,
        },
      }),
    ]);

    const ordersHandled = ordersAgg._count.id;
    const totalRevenueHandled = Number(ordersAgg._sum.totalAmount ?? 0);
    const tablesServed = distinctTables.length;
    const totalShiftMinutes = Number(shiftsAgg._sum.totalMinutes ?? 0);
    const totalShifts = shiftsAgg._count.id;

    return NextResponse.json({
      member,
      currency: restaurant?.currency ?? "USD",
      metrics: {
        ordersHandled,
        tablesServed,
        totalRevenueHandled,
        avgOrderValue:
          ordersHandled > 0 ? totalRevenueHandled / ordersHandled : 0,
        totalShifts,
        totalShiftHours: Number((totalShiftMinutes / 60).toFixed(1)),
      },
      recentLogs: recentLogs.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
