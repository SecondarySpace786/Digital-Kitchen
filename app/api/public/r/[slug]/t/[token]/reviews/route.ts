import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { guestReviewSchema } from "@/lib/validations/guest";
import { submitGuestReview } from "@/services/guest.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    const body = await request.json();
    const parsed = guestReviewSchema.parse(body);
    const result = await submitGuestReview(slug, token, parsed);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
