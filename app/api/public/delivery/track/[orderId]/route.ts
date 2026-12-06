import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { getPublicDeliveryTracking } from "@/services/public-delivery.service";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  await connection();
  try {
    const { orderId } = await params;
    const data = await getPublicDeliveryTracking(orderId);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}
