import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { menuCategorySchema } from "@/lib/validations/restaurant";
import {
  createMenuCategory,
  listMenuCategories,
} from "@/services/menu.service";

export async function GET() {
  try {
    const session = await requireApiPermission("menu.manage");
    const categories = await listMenuCategories(session.restaurantId);
    return NextResponse.json({ categories });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiPermission("menu.manage");
    const body = await request.json();
    const parsed = menuCategorySchema.parse(body);
    const category = await createMenuCategory(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
