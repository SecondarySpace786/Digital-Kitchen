import { connection, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { listRestaurantCustomers } from "@/services/customer.service";

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
    ]);
    if (!session.restaurantId) {
      return NextResponse.json({ customers: [] });
    }
    const customers = await listRestaurantCustomers(session.restaurantId);
    return NextResponse.json({ customers });
  } catch (error) {
    return handleApiError(error);
  }
}
