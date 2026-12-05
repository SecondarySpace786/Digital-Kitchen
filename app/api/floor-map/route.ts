import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";
import { getFloorMapData } from "@/services/operations.service";

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER",
    ]);
    if (!session.restaurantId) {
      return NextResponse.json({ tables: [], serviceRequests: [] });
    }
    const data = await getFloorMapData(session.restaurantId);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE() {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER",
    ]);
    if (!session.restaurantId) {
      return NextResponse.json({ cleared: 0 });
    }
    const result = await prisma.serviceRequest.updateMany({
      where: {
        restaurantId: session.restaurantId,
        status: { in: ["OPEN", "ACKNOWLEDGED"] },
      },
      data: {
        status: "RESOLVED",
        resolvedAt: new Date(),
      },
    });
    return NextResponse.json({ cleared: result.count });
  } catch (error) {
    return handleApiError(error);
  }
}
