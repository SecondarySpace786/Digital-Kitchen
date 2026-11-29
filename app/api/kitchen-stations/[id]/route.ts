import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { kitchenStationSchema } from "@/lib/validations/restaurant";
import {
  deleteKitchenStation,
  updateKitchenStation,
} from "@/services/kitchen.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = kitchenStationSchema.parse(body);
    const station = await updateKitchenStation(
      session.restaurantId,
      id,
      session.userId,
      parsed
    );
    return NextResponse.json({ station });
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
    const result = await deleteKitchenStation(
      session.restaurantId,
      id,
      session.userId
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
