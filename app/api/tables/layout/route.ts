import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession, requireApiPermission } from "@/lib/tenant";
import { floorLayoutSaveSchema } from "@/lib/validations/restaurant";
import {
  getFloorZonesLayout,
  listTables,
  saveFloorPlanLayout,
} from "@/services/table.service";

export async function GET() {
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
    ]);
    const [tables, zonesLayout] = await Promise.all([
      listTables(session.restaurantId),
      getFloorZonesLayout(session.restaurantId),
    ]);
    return NextResponse.json({ tables, zonesLayout });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await requireApiPermission("tables.manage");
    const body = await request.json();
    const parsed = floorLayoutSaveSchema.parse(body);
    const result = await saveFloorPlanLayout(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
