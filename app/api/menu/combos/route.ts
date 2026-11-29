import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { comboDealSchema } from "@/lib/validations/restaurant";
import { createComboDeal, listComboDeals } from "@/services/menu.service";

export async function GET() {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const combos = await listComboDeals(session.restaurantId);
    return NextResponse.json({ combos });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const parsed = comboDealSchema.parse(body);
    const combo = await createComboDeal(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json({ combo }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
