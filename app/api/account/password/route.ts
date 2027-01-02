import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { AppError, handleApiError } from "@/lib/errors";
import { recordStaffActivitySafe } from "@/lib/activity";
import { passwordSchema } from "@/lib/validations/employee";
import { endLogins } from "@/services/login-session.service";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required."),
  newPassword: passwordSchema,
});

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(undefined, { readOnlyMayPost: true });
    const body = await request.json();
    const { currentPassword, newPassword } = changePasswordSchema.parse(body);

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, passwordHash: true, email: true },
    });

    if (!user) {
      throw new AppError(
        "Password updates require a signed-in database account (not PIN preview mode).",
        400,
        "PREVIEW_MODE"
      );
    }

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      throw new AppError(
        "Current password is incorrect.",
        400,
        "INVALID_CURRENT_PASSWORD"
      );
    }

    const nextHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: nextHash },
    });
    // Other devices must sign in again with the new password.
    await endLogins(user.id, { exceptId: session.loginId });
    await recordStaffActivitySafe(prisma, {
      restaurantId: session.restaurantId,
      userId: user.id,
      action: "Changed their password",
      entityType: "Security",
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
