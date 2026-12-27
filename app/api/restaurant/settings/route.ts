import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { updateSettingsSchema } from "@/lib/validations/restaurant";
import {
  getRestaurantSettings,
  updateRestaurantSettings,
} from "@/services/restaurant.service";

export async function GET() {
  try {
    const session = await requireApiPermission("settings.manage");
    const settings = await getRestaurantSettings(session.restaurantId);
    return NextResponse.json({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiPermission("settings.manage");
    const body = await request.json();
    const parsed = updateSettingsSchema.parse(body);
    const settings = await updateRestaurantSettings(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}
