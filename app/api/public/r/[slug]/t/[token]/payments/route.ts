import { once } from "@/lib/idempotency";
import { connection, NextRequest } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requestCookies } from "@/lib/guest-cookie";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { guestPaymentSchema } from "@/lib/validations/guest";
import { submitGuestPayment } from "@/services/guest.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    await assertSharedLimit(`pay:${token}:${clientIp(request.headers)}`, 10, 60_000);
    const parsed = guestPaymentSchema.parse(await request.json());
    return await once({ userId: "guest" }, request, () => submitGuestPayment(slug, token, parsed, requestCookies(request)), 201);
  } catch (error) {
    return handleApiError(error);
  }
}
