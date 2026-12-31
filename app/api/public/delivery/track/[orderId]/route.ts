import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requestCookies } from "@/lib/guest-cookie";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { route } from "@/lib/route";
import { deliveryReady, requireDelivery } from "@/services/delivery/ready";
import { getTracking, trackedId, trackingAction, trackingActionInput } from "@/services/delivery/tracking.service";
import { getPublicDeliveryTracking } from "@/services/public-delivery.service";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  await connection();
  try {
    const { orderId } = await params;
    if (await deliveryReady()) {
      await trackedId(orderId);
      return NextResponse.json(await getTracking(orderId));
    }
    return NextResponse.json(await getPublicDeliveryTracking(orderId));
  } catch (error) {
    return handleApiError(error);
  }
}

export const POST = route<{ orderId: string }>(async (request, { orderId }) => {
  assertRateLimit(`track:${clientIp(request.headers)}`, 20, 60_000);
  await requireDelivery();
  return trackingAction(orderId, trackingActionInput.parse(await request.json()), requestCookies(request));
});
