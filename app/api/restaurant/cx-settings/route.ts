import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import { DEFAULT_CX_SETTINGS, parseCxSettings } from "@/lib/cx/settings";

const cxSettingsSchema = z.object({
  guestOrderingEnabled: z.boolean().optional(),
  groupOrderingEnabled: z.boolean().optional(),
  maxGroupParticipants: z.number().int().min(2).max(50).optional(),
  individualPaymentsEnabled: z.boolean().optional(),
  sharedDishSplittingEnabled: z.boolean().optional(),
  customSplitEnabled: z.boolean().optional(),
  recommendationsEnabled: z.boolean().optional(),
  favouritesEnabled: z.boolean().optional(),
  reorderEnabled: z.boolean().optional(),
  gamesEnabled: z.boolean().optional(),
  feedbackEnabled: z.boolean().optional(),
  complaintsEnabled: z.boolean().optional(),
  waiterRequestsEnabled: z.boolean().optional(),
  supportedLanguages: z.array(z.enum(["en", "roman", "ur"])).min(1).max(3).optional(),
  defaultLanguage: z.enum(["en", "roman", "ur"]).optional(),
  welcomeMessage: z.string().trim().min(1).max(200).optional(),
  showPrepTime: z.boolean().optional(),
  showIngredientsAndAllergens: z.boolean().optional(),
  customerNotificationsEnabled: z.boolean().optional(),
});

export async function GET() {
  try {
    const session = await requireApiPermission("settings.manage");
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: { alertThresholds: true },
    });
    return NextResponse.json({
      settings: parseCxSettings(restaurant?.alertThresholds),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("settings.manage");
    const body = cxSettingsSchema.parse(await request.json());

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: { alertThresholds: true },
    });

    const root =
      restaurant?.alertThresholds &&
      typeof restaurant.alertThresholds === "object" &&
      !Array.isArray(restaurant.alertThresholds)
        ? { ...(restaurant.alertThresholds as Record<string, unknown>) }
        : {};

    const current = parseCxSettings(root);
    const next = {
      ...DEFAULT_CX_SETTINGS,
      ...current,
      ...body,
    };

    root.customerExperience = next;

    await prisma.restaurant.update({
      where: { id: session.restaurantId },
      data: { alertThresholds: root as object },
    });

    return NextResponse.json({ settings: next });
  } catch (error) {
    return handleApiError(error);
  }
}
