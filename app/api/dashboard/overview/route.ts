import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { getRestaurantDashboardOverview } from "@/services/dashboard.service";

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession();
    return NextResponse.json(await getRestaurantDashboardOverview(session.restaurantId));
  } catch (error) {
    return handleApiError(error);
  }
}
