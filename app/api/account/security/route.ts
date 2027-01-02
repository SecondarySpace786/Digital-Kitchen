import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/access";
import { recordStaffActivitySafe } from "@/lib/activity";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission, requireTenantApiSession } from "@/lib/tenant";
import { endLogins, listLogins } from "@/services/login-session.service";
import { twoFactorStatus } from "@/services/two-factor.service";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("end"), id: z.string().min(1) }),
  z.object({ action: z.literal("endOthers") }),
  z.object({ action: z.literal("idleLock"), minutes: z.coerce.number().int().min(0).max(480) }),
]);

export async function GET() {
  try {
    const session = await requireTenantApiSession();
    const [twoFactor, logins, restaurant] = await Promise.all([
      twoFactorStatus(session.userId),
      listLogins(session.userId, session.loginId),
      prisma.restaurant.findUniqueOrThrow({
        where: { id: session.restaurantId },
        select: { idleLockMinutes: true },
      }),
    ]);
    return NextResponse.json({
      twoFactor,
      logins,
      idleLockMinutes: restaurant.idleLockMinutes,
      canSetIdleLock: can(session, "settings.manage"),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const input = actionSchema.parse(await request.json());
    const session =
      input.action === "idleLock"
        ? await requireApiPermission("settings.manage")
        : await requireTenantApiSession(undefined, { readOnlyMayPost: true });

    if (input.action === "idleLock") {
      await prisma.restaurant.update({
        where: { id: session.restaurantId },
        data: { idleLockMinutes: input.minutes },
      });
    } else {
      // Scoped to the signed-in user, so one account cannot end another's session.
      await endLogins(
        session.userId,
        input.action === "end" ? { id: input.id } : { exceptId: session.loginId }
      );
    }
    await recordStaffActivitySafe(prisma, {
      restaurantId: session.restaurantId,
      userId: session.userId,
      action:
        input.action === "idleLock"
          ? `Set automatic sign-out to ${input.minutes} minutes`
          : "Signed out devices",
      entityType: "Security",
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
