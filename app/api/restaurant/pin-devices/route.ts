import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";
import { createDeviceToken, DEVICE_COOKIE, DEVICE_MAX_AGE } from "@/lib/trusted-device";

const schema = z.object({ action: z.enum(["require", "allow-any", "authorize", "revoke-all"]) });

/** Which devices may sign staff in with a PIN. Owner only. */
export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER"]);
    if (session.previewLabel) throw new ForbiddenError("Exit the preview first.");
    const { action } = schema.parse(await request.json());
    const restaurant = await prisma.restaurant.update({
      where: { id: session.restaurantId },
      data: {
        ...(action === "require" ? { pinDevicesOnly: true } : {}),
        ...(action === "allow-any" ? { pinDevicesOnly: false } : {}),
        ...(action === "revoke-all" ? { pinDeviceVersion: { increment: 1 } } : {}),
      },
      select: { id: true, pinDevicesOnly: true, pinDeviceVersion: true },
    });

    const response = NextResponse.json({ pinDevicesOnly: restaurant.pinDevicesOnly });
    if (action === "authorize") {
      response.cookies.set(DEVICE_COOKIE, createDeviceToken(restaurant.id, restaurant.pinDeviceVersion), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: DEVICE_MAX_AGE,
        path: "/",
      });
    }
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
