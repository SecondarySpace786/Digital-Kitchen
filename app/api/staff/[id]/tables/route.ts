import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { assignTables } from "@/services/staff.service";

const schema = z.object({ tableIds: z.array(z.string().min(1)).max(500) });

export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiPermission("tables.assign");
    const { id } = await context.params;
    const { tableIds } = schema.parse(await request.json());
    await assignTables(session, id, tableIds);
    return NextResponse.json({ assigned: tableIds.length });
  } catch (error) {
    return handleApiError(error);
  }
}
