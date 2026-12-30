import { connection, NextRequest, NextResponse } from "next/server";
import { requestCookies } from "@/lib/guest-cookie";
import { handleApiError } from "@/lib/errors";
import {
  createPublicBooking,
  createPublicBookingSchema,
  getPublicBookingInfo,
} from "@/services/booking.service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  await connection();
  try {
    const { slug } = await params;
    const phone = request.nextUrl.searchParams.get("phone") ?? undefined;
    const partySizeParam = request.nextUrl.searchParams.get("partySize");
    const reservedFor =
      request.nextUrl.searchParams.get("reservedFor") ?? undefined;
    const partySize = partySizeParam ? Number(partySizeParam) : undefined;
    const data = await getPublicBookingInfo(slug, phone, {
      partySize:
        partySize && Number.isFinite(partySize) ? partySize : undefined,
      reservedFor,
    });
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
    const parsed = createPublicBookingSchema.parse(body);
    const result = await createPublicBooking(slug, parsed, requestCookies(request));
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
