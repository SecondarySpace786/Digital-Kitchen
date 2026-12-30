import { connection, NextRequest, NextResponse } from "next/server";
import { requestCookies } from "@/lib/guest-cookie";
import { handleApiError } from "@/lib/errors";
import { guestGameCreateSchema } from "@/lib/validations/guest";
import { createGuestGameSession } from "@/services/guest.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    const body = await request.json();
    const parsed = guestGameCreateSchema.parse(body);
    const game = await createGuestGameSession(slug, token, parsed, requestCookies(request));
    return NextResponse.json({ game }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
