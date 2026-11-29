import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { kitchenStationSchema } from "@/lib/validations/restaurant";
import {
  createKitchenStation,
  listKitchenStations,
} from "@/services/kitchen.service";

export async function GET() {
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "KITCHEN",
    ]);
    const stations = await listKitchenStations(session.restaurantId);
    return NextResponse.json({ stations });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const parsed = kitchenStationSchema.parse(body);
    const station = await createKitchenStation(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json({ station }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
