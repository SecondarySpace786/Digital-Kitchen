import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requestCookies, withGuestPass } from "@/lib/guest-cookie";
import { assertRateLimit, assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { joinGuestVisit } from "@/services/guest.service";

const schema = z.object({ code: z.string().trim().max(8).optional() });

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string }> }
) {
  await connection();
  try {
    const { slug, token } = await context.params;
    const { code } = schema.parse(await request.json().catch(() => ({})));
    const ip = clientIp(request.headers);
    // Keeps the four-digit table code from being guessed.
    if (code) await assertSharedLimit(`join-code:${token}:${ip}`, 8, 10 * 60_000);
    // Everyone at a table shares the restaurant's Wi-Fi address, so plain joins get far more room.
    else assertRateLimit(`join:${token}:${ip}`, 60, 10 * 60_000);
    const { tableId, pass } = await joinGuestVisit(slug, token, code, requestCookies(request));
    return withGuestPass(NextResponse.json({ joined: true }), tableId, pass);
  } catch (error) {
    return handleApiError(error);
  }
}
