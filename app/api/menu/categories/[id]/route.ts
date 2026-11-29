import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { menuCategorySchema } from "@/lib/validations/restaurant";
import {
  deleteMenuCategory,
  updateMenuCategory,
} from "@/services/menu.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = menuCategorySchema.parse(body);
    const category = await updateMenuCategory(
      session.restaurantId,
      id,
      session.userId,
      parsed
    );
    return NextResponse.json({ category });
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
    const result = await deleteMenuCategory(
      session.restaurantId,
      id,
      session.userId
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
