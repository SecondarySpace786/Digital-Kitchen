import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requestCookies, withGuestPass } from "@/lib/guest-cookie";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { guestOrderSchema } from "@/lib/validations/guest";
import { placeGuestOrder } from "@/services/guest.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    await assertSharedLimit(`order:${token}:${clientIp(request.headers)}`, 10, 60_000);
    const parsed = guestOrderSchema.parse(await request.json());
    const { tableId, pass, ...result } = await placeGuestOrder(slug, token, parsed, requestCookies(request));
    return withGuestPass(NextResponse.json(result, { status: 201 }), tableId, pass);
  } catch (error) {
    return handleApiError(error);
  }
}
