import { connection, NextRequest, NextResponse } from "next/server";
import { requestCookies } from "@/lib/guest-cookie";
import { handleApiError } from "@/lib/errors";
import {
  createPublicDeliveryOrder,
  createPublicDeliveryOrderSchema,
  getPublicDeliveryMenu,
} from "@/services/public-delivery.service";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  await connection();
  try {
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
    const result = await createPublicDeliveryOrder(slug, parsed, requestCookies(request));
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
