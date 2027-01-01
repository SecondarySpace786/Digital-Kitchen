import { logError } from "@/lib/log";
import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { sendPasswordReset } from "@/services/password-reset.service";

const schema = z.object({ email: z.string().trim().email("Enter a valid email address.").toLowerCase() });
const WINDOW_MS = 15 * 60_000;

export async function POST(request: NextRequest) {
  try {
    const { email } = schema.parse(await request.json());
    await assertSharedLimit(`forgot:${clientIp(request.headers)}`, 10, WINDOW_MS);
    await assertSharedLimit(`forgot:${email}`, 3, WINDOW_MS);
    // Sent after replying, so neither the answer nor its timing shows whether the account exists.
    after(() => sendPasswordReset(email).catch((error) => logError("PASSWORD_RESET", error)));
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
