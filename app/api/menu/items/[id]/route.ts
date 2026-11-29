import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { menuItemSchema } from "@/lib/validations/restaurant";
import {
  deleteMenuItem,
  toggleMenuItemAvailability,
  updateMenuItem,
} from "@/services/menu.service";

const quickToggleSchema = z.object({
  isAvailable: z.boolean(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { id } = await context.params;
    const body = await request.json();

    if (
      body &&
      typeof body === "object" &&
      Object.keys(body).length === 1 &&
      "isAvailable" in body
    ) {
      const { isAvailable } = quickToggleSchema.parse(body);
      const item = await toggleMenuItemAvailability(
        session.restaurantId,
        id,
        isAvailable
      );
      return NextResponse.json({ item });
    }

    const parsed = menuItemSchema.parse(body);
    const item = await updateMenuItem(
      session.restaurantId,
      id,
      session.userId,
      parsed
    );
    return NextResponse.json({ item });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { id } = await context.params;
    const result = await deleteMenuItem(
      session.restaurantId,
      id,
      session.userId
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
