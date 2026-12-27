import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requestCookies } from "@/lib/guest-cookie";
import { getGuestTableExperience } from "@/services/guest.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    const data = await getGuestTableExperience(slug, token, requestCookies(request));
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}
