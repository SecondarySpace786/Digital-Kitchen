import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requestCookies } from "@/lib/guest-cookie";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { guestPaymentSchema } from "@/lib/validations/guest";
import { submitGuestPayment } from "@/services/guest.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    assertRateLimit(`pay:${token}:${clientIp(request.headers)}`, 10, 60_000);
    const parsed = guestPaymentSchema.parse(await request.json());
    const result = await submitGuestPayment(slug, token, parsed, requestCookies(request));
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
