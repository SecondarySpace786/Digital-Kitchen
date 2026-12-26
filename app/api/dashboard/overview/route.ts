import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { getRestaurantDashboardOverview } from "@/services/dashboard.service";

export async function GET() {
  await connection();
  try {
    const session = await requireApiPermission("overview.view");
    return NextResponse.json(await getRestaurantDashboardOverview(session.restaurantId));
  } catch (error) {
    return handleApiError(error);
  }
}
