import { assertRateLimit, assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { connection, NextRequest, NextResponse } from "next/server";
import { requestCookies } from "@/lib/guest-cookie";
import { handleApiError } from "@/lib/errors";
import {
  createPublicDeliveryOrder,
  createPublicDeliveryOrderSchema,
  getPublicDeliveryMenu,
} from "@/services/public-delivery.service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  await connection();
  try {
    assertRateLimit(`delivery-menu:${clientIp(request.headers)}`, 120, 60_000);
    const { slug } = await params;
    const data = await getPublicDeliveryMenu(slug);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  await connection();
  try {
    const { slug } = await params;
    const body = await request.json();
    const parsed = createPublicDeliveryOrderSchema.parse(body);
    await assertSharedLimit(`delivery-order:${clientIp(request.headers)}`, 30, 10 * 60_000);
    const result = await createPublicDeliveryOrder(slug, parsed, requestCookies(request));
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
