import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";

const aiSettingsSchema = z.object({
  aiAssistantEnabled: z.boolean().optional(),
  aiMenuEnabled: z.boolean().optional(),
});

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession();
    if (!session.restaurantId) {
      return NextResponse.json({
        aiAssistantEnabled: true,
        aiMenuEnabled: true,
      });
    }
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: {
        aiAssistantEnabled: true,
        aiMenuEnabled: true,
      },
    });
    return NextResponse.json({
      aiAssistantEnabled: restaurant?.aiAssistantEnabled ?? true,
      aiMenuEnabled: restaurant?.aiMenuEnabled ?? true,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const parsed = aiSettingsSchema.parse(body);

    const updated = await prisma.restaurant.update({
      where: { id: session.restaurantId },
      data: {
        ...(parsed.aiAssistantEnabled !== undefined
          ? { aiAssistantEnabled: parsed.aiAssistantEnabled }
          : {}),
        ...(parsed.aiMenuEnabled !== undefined
          ? { aiMenuEnabled: parsed.aiMenuEnabled }
          : {}),
      },
      select: {
        aiAssistantEnabled: true,
        aiMenuEnabled: true,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
