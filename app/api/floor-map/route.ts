import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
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
