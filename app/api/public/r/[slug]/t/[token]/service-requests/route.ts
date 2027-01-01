import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requestCookies } from "@/lib/guest-cookie";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { guestServiceRequestSchema } from "@/lib/validations/guest";
import { createGuestServiceRequest } from "@/services/guest.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    await assertSharedLimit(`service:${token}:${clientIp(request.headers)}`, 6, 60_000);
    const parsed = guestServiceRequestSchema.parse(await request.json());
    const created = await createGuestServiceRequest(slug, token, parsed, requestCookies(request));
    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
