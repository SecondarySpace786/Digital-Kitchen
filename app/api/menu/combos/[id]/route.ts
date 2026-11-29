import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { comboDealSchema } from "@/lib/validations/restaurant";
import { deleteComboDeal, updateComboDeal } from "@/services/menu.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = comboDealSchema.parse(body);
    const combo = await updateComboDeal(
      session.restaurantId,
      id,
      session.userId,
      parsed
    );
    return NextResponse.json({ combo });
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
    const result = await deleteComboDeal(
      session.restaurantId,
      id,
      session.userId
    );
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
