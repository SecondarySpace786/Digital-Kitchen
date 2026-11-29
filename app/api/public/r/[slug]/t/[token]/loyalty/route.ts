import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { guestLoyaltyQuerySchema } from "@/lib/validations/guest";
import { getGuestLoyaltyStatus } from "@/services/guest.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    const email = request.nextUrl.searchParams.get("email") ?? "";
    const parsed = guestLoyaltyQuerySchema.parse({ email });
    const data = await getGuestLoyaltyStatus(slug, token, parsed.email);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}
