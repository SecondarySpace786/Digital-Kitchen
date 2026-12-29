import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireApiPermission } from "@/lib/tenant";
import { DEFAULT_ESCALATION_CONFIG } from "@/lib/cx/complaints";

const schema = z.object({
  enabled: z.boolean().optional(),
  supervisorMinutes: z.number().int().min(1).max(120).optional(),
  managerMinutes: z.number().int().min(1).max(240).optional(),
  ownerMinutes: z.number().int().min(1).max(480).optional(),
  followUpExpiryDays: z.number().int().min(7).max(365).optional(),
  recurringThreshold: z.number().int().min(2).max(20).optional(),
  compensationApprovalLimit: z.number().min(0).max(100_000).optional(),
  recognitionEnabled: z.boolean().optional(),
  kitchenInstructionsEnabled: z.boolean().optional(),
  deliveryInstructionsEnabled: z.boolean().optional(),
  bookingAlertsEnabled: z.boolean().optional(),
  posAlertsEnabled: z.boolean().optional(),
});

export async function GET() {
  try {
    const session = await requireApiPermission("settings.manage");
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: { alertThresholds: true },
    });
    const root =
      restaurant?.alertThresholds && typeof restaurant.alertThresholds === "object" && !Array.isArray(restaurant.alertThresholds)
        ? (restaurant.alertThresholds as Record<string, unknown>)
        : {};
    const saved =
      root.complaintRecovery && typeof root.complaintRecovery === "object" && !Array.isArray(root.complaintRecovery)
        ? (root.complaintRecovery as Partial<typeof DEFAULT_ESCALATION_CONFIG>)
        : {};
    return NextResponse.json({ settings: { ...DEFAULT_ESCALATION_CONFIG, ...saved } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("settings.manage");
    const body = schema.parse(await request.json());

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: session.restaurantId },
      select: { alertThresholds: true },
    });
    const root =
      restaurant?.alertThresholds && typeof restaurant.alertThresholds === "object" && !Array.isArray(restaurant.alertThresholds)
        ? { ...(restaurant.alertThresholds as Record<string, unknown>) }
        : {};
    const saved =
      root.complaintRecovery && typeof root.complaintRecovery === "object" && !Array.isArray(root.complaintRecovery)
        ? (root.complaintRecovery as Partial<typeof DEFAULT_ESCALATION_CONFIG>)
        : {};

    const next = { ...DEFAULT_ESCALATION_CONFIG, ...saved, ...body };
    root.complaintRecovery = next;

    await prisma.restaurant.update({
      where: { id: session.restaurantId },
      data: { alertThresholds: root as object },
    });

    return NextResponse.json({ settings: next });
  } catch (error) {
    return handleApiError(error);
  }
}
