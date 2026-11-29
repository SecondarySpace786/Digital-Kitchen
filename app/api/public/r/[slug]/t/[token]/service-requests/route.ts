import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { guestServiceRequestSchema } from "@/lib/validations/guest";
import { createGuestServiceRequest } from "@/services/guest.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    const body = await request.json();
    const parsed = guestServiceRequestSchema.parse(body);
    const created = await createGuestServiceRequest(slug, token, parsed);
    return NextResponse.json({ request: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
