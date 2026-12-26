import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { listRestaurantOrders } from "@/services/operations.service";

export async function GET() {
  await connection();
  try {
    const session = await requireApiPermission("orders.view");
    if (!session.restaurantId) {
      return NextResponse.json({ orders: [] });
    }
    const orders = await listRestaurantOrders(session.restaurantId, session);
    return NextResponse.json({ orders });
  } catch (error) {
    return handleApiError(error);
  }
}
