import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { updateEmployeeSchema } from "@/lib/validations/employee";
import { setStaffActive, updateStaffMember } from "@/services/staff.service";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const session = await requireApiPermission("staff.manage");
    const { id } = await context.params;
    const input = updateEmployeeSchema.parse(await request.json());
    return NextResponse.json({ member: await updateStaffMember(session, id, input) });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Deactivates: staff records are kept for their history. */
export async function DELETE(_request: NextRequest, context: Context) {
  try {
    const session = await requireApiPermission("staff.manage");
    const { id } = await context.params;
    return NextResponse.json({ member: await setStaffActive(session, id, false) });
  } catch (error) {
    return handleApiError(error);
  }
}
