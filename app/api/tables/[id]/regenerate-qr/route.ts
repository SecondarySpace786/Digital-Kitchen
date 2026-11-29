import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { regenerateTableQr } from "@/services/table.service";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { id } = await context.params;
    const table = await regenerateTableQr(
      session.restaurantId,
      id,
      session.userId
    );
    return NextResponse.json({ table });
  } catch (error) {
    return handleApiError(error);
  }
}
