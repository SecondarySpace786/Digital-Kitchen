import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { once } from "@/lib/idempotency";
import { requireApiPermission } from "@/lib/tenant";
import { assertMayRecordPayment } from "@/lib/delivery-permissions";
import {
  createDeliveryOrder,
  createDeliveryOrderSchema,
  getDeliveryWorkspaceData,
} from "@/services/delivery.service";

export async function GET(request: NextRequest) {
  await connection();
  try {
    const session = await requireApiPermission("delivery.manage");
    const rangeParam = request.nextUrl.searchParams.get("range");
    const range =
      rangeParam === "daily" ||
      rangeParam === "weekly" ||
      rangeParam === "monthly" ||
      rangeParam === "all"
        ? rangeParam
        : "monthly";

    if (!session.restaurantId) {
      return NextResponse.json({
        currency: "USD",
        restaurantName: "TableOS",
        restaurantSlug: "workspace",
        overview: {
          totalDeliveries: 0,
          activeDeliveries: 0,
          pendingDeliveries: 0,
          completedDeliveries: 0,
          cancelledDeliveries: 0,
          failedDeliveries: 0,
          totalRevenue: 0,
          totalDeliveryFees: 0,
          avgDeliveryMinutes: 0,
        },
        deliveries: [],
        riders: [],
        riderPerformance: [],
        settings: {
          isEnabled: true,
          defaultFee: 0,
          minOrderAmount: 0,
          freeDeliveryThreshold: null,
          estimatedMinutes: 35,
          availableHours: "11:00 AM - 11:00 PM",
          areaFees: [],
          paymentOptions: ["CASH", "CARD"],
        },
        menuItems: [],
      });
    }

    const data = await getDeliveryWorkspaceData(session.restaurantId, range);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireApiPermission("delivery.manage");
    const body = await request.json();
    const parsed = createDeliveryOrderSchema.parse(body);
    assertMayRecordPayment(session, parsed.paymentStatus);
    return await once(session, request, async () => ({
      delivery: await createDeliveryOrder(session.restaurantId, session.userId, parsed, session.name),
    }), 201);
  } catch (error) {
    return handleApiError(error);
  }
}
