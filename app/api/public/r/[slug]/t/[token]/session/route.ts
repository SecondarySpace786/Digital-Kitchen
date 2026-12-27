import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { withGuestPass } from "@/lib/guest-cookie";
import { assertRateLimit, clientIp } from "@/lib/rate-limit";
import { joinGuestVisit } from "@/services/guest.service";

const schema = z.object({ code: z.string().trim().max(8).optional() });

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    // Keeps the four-digit table code from being guessed.
    assertRateLimit(`join:${token}:${clientIp(request.headers)}`, 8, 10 * 60_000);
    const { code } = schema.parse(await request.json().catch(() => ({})));
    const { tableId, pass } = await joinGuestVisit(slug, token, code);
    return withGuestPass(NextResponse.json({ joined: true }), tableId, pass);
  } catch (error) {
    return handleApiError(error);
  }
}
