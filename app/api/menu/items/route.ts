import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { menuItemSchema } from "@/lib/validations/restaurant";
import { createMenuItem, listMenuItems } from "@/services/menu.service";

export async function GET() {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const items = await listMenuItems(session.restaurantId);
    return NextResponse.json({ items });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const parsed = menuItemSchema.parse(body);
    const item = await createMenuItem(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
