import { connection, NextRequest, NextResponse } from "next/server";
import { requestCookies } from "@/lib/guest-cookie";
import { handleApiError } from "@/lib/errors";
import { guestGameActionSchema } from "@/lib/validations/guest";
import { updateGuestGameSession } from "@/services/guest.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string; gameId: string }> }
) {
  await connection();
  try {
    const { slug, token, gameId } = await context.params;
    const body = await request.json();
    const parsed = guestGameActionSchema.parse(body);
    const game = await updateGuestGameSession(slug, token, gameId, parsed, requestCookies(request));
    return NextResponse.json({ game });
  } catch (error) {
    return handleApiError(error);
  }
}
