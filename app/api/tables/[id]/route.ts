import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { tableSchema } from "@/lib/validations/restaurant";
import { deleteTable, updateTable } from "@/services/table.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
    ]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = tableSchema.parse(body);
    const table = await updateTable(
      session.restaurantId,
      id,
      session.userId,
      parsed
    );
    return NextResponse.json({ table });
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
    const result = await deleteTable(session.restaurantId, id, session.userId);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
