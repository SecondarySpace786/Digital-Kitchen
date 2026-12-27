import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession, requireApiPermission } from "@/lib/tenant";
import { tableSchema } from "@/lib/validations/restaurant";
import { createTable, listTables } from "@/services/table.service";

export async function GET() {
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
    ]);
    const tables = await listTables(session.restaurantId, session);
    return NextResponse.json({ tables });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiPermission("tables.manage");
    const body = await request.json();
    const parsed = tableSchema.parse(body);
    const table = await createTable(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json({ table }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
