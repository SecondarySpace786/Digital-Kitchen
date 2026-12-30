import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { REAL_REQUEST } from "@/lib/cx/service-requests";
import { tableScope } from "@/lib/scope";
import { requireApiPermission } from "@/lib/tenant";
import { cxReady } from "@/services/cx/ready";
import { getFloorMapData } from "@/services/operations.service";

export async function GET() {
  await connection();
  try {
    const session = await requireApiPermission("reservations.view", "payments.process");
    if (!session.restaurantId) {
      return NextResponse.json({ tables: [], serviceRequests: [] });
    }
    const data = await getFloorMapData(session.restaurantId, session);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE() {
  await connection();
  try {
    const session = await requireApiPermission("orders.serve");
    if (!session.restaurantId) {
      return NextResponse.json({ cleared: 0 });
    }
    const cxTables = await cxReady();
    const now = new Date();
    const open = {
      restaurantId: session.restaurantId,
      status: { in: ["OPEN", "ACKNOWLEDGED"] },
      table: tableScope(session),
      ...REAL_REQUEST,
    } satisfies Prisma.ServiceRequestWhereInput;
    const cleared = await prisma.$transaction(async (tx) => {
      if (cxTables) await tx.serviceRequestDetail.updateMany({ where: { request: open }, data: { stage: "COMPLETED", completedAt: now } });
      return (await tx.serviceRequest.updateMany({ where: open, data: { status: "RESOLVED", resolvedAt: now } })).count;
    });
    return NextResponse.json({ cleared });
  } catch (error) {
    return handleApiError(error);
  }
}
