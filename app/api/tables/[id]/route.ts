import { NextRequest, NextResponse } from "next/server";
import { can } from "@/lib/access";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { requireApiPermission, requireTenantApiSession } from "@/lib/tenant";
import { tableSchema, tableStatusSchema } from "@/lib/validations/restaurant";
import { deleteTable, updateTable, updateTableStatus } from "@/services/table.service";

/** A body with only `status` is a floor action; anything else edits the table. */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiPermission("tables.manage", "tables.clean");
    const { id } = await context.params;
    const body = await request.json();

    const statusOnly = tableStatusSchema.safeParse(body);
    if (statusOnly.success) {
      const table = await updateTableStatus(session, id, statusOnly.data.status);
      return NextResponse.json({ table });
    }

    if (!can(session, "tables.manage")) throw new ForbiddenError();
    const table = await updateTable(
      session.restaurantId,
      id,
      session.userId,
      tableSchema.parse(body)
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
