import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { assertSharedLimit } from "@/lib/rate-limit";
import { requireTenantApiSession } from "@/lib/tenant";
import { disableTwoFactor, enableTwoFactor, setUpTwoFactor } from "@/services/two-factor.service";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("setup"), password: z.string().min(1).max(100) }),
  z.object({ action: z.literal("enable"), code: z.string().trim().min(6).max(12) }),
  z.object({ action: z.literal("disable"), password: z.string().min(1).max(100) }),
]);

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(undefined, { readOnlyMayPost: true });
    await assertSharedLimit(`2fa:${session.userId}`, 10, 10 * 60_000);
    const input = schema.parse(await request.json());

    if (input.action === "setup") {
      return NextResponse.json(await setUpTwoFactor(session.userId, input.password));
    }
    const result =
      input.action === "enable"
        ? await enableTwoFactor(session.userId, input.code)
        : (await disableTwoFactor(session.userId, input.password), { success: true });
    await recordStaffActivitySafe(prisma, {
      restaurantId: session.restaurantId,
      userId: session.userId,
      action: `Turned two-factor sign-in ${input.action === "enable" ? "on" : "off"}`,
      entityType: "Security",
    });
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
