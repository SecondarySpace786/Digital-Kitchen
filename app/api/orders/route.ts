import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { listRestaurantOrders } from "@/services/operations.service";

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
      "KITCHEN",
      "CASHIER",
    ]);
    if (!session.restaurantId) {
      return NextResponse.json({ orders: [] });
    }
    const orders = await listRestaurantOrders(session.restaurantId);
    return NextResponse.json({ orders });
  } catch (error) {
    return handleApiError(error);
  }
}
