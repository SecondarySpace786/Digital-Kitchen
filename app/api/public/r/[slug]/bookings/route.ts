import { connection, NextRequest, NextResponse } from "next/server";
import { requestCookies } from "@/lib/guest-cookie";
import { handleApiError } from "@/lib/errors";
import { once } from "@/lib/idempotency";
import { assertRateLimit, assertSharedLimit, clientIp } from "@/lib/rate-limit";
import {
  BOOKING_COOKIE,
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
    assertRateLimit(`booking-look:${clientIp(request.headers)}`, 240, 60_000);
    const phone = request.nextUrl.searchParams.get("phone") ?? undefined;
    if (phone) await assertSharedLimit(`booking-phone:${clientIp(request.headers)}`, 60, 10 * 60_000);
    const partySizeParam = request.nextUrl.searchParams.get("partySize");
    const reservedFor =
      request.nextUrl.searchParams.get("reservedFor") ?? undefined;
    const partySize = partySizeParam ? Number(partySizeParam) : undefined;
    const data = await getPublicBookingInfo(slug, phone, {
      partySize:
        partySize && Number.isFinite(partySize) ? partySize : undefined,
      reservedFor,
    }, requestCookies(request));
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
    const ip = clientIp(request.headers);
    // Guests of one venue share an address, so the tight limit is on the phone number.
    await assertSharedLimit(`booking:${ip}`, 30, 10 * 60_000);
    await assertSharedLimit(`booking:${slug}:${parsed.guestPhone}`, 6, 60 * 60_000);
    let pass: string | null = null;
    const response = await once({ userId: "guest" }, request, async () => {
      const created = await createPublicBooking(slug, parsed, requestCookies(request));
      pass = created.pass;
      return { booking: created.booking, queuePosition: created.queuePosition };
    }, 201);
    if (pass) {
      response.cookies.set(BOOKING_COOKIE, pass, {
        httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/public", maxAge: 60 * 86_400,
      });
    }
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
