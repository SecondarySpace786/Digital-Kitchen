import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { assertSharedLimit, clientIp } from "@/lib/rate-limit";
import { passwordSchema } from "@/lib/validations/employee";
import { resetPassword } from "@/services/password-reset.service";

const schema = z.object({ token: z.string().min(1).max(300), password: passwordSchema });

export async function POST(request: NextRequest) {
  try {
    await assertSharedLimit(`reset:${clientIp(request.headers)}`, 10, 15 * 60_000);
    const { token, password } = schema.parse(await request.json());
    await resetPassword(token, password);
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
