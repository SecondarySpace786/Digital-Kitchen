import { NextRequest, NextResponse } from "next/server";
import { ForbiddenError, handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { updateStaffSchema } from "@/lib/validations/restaurant";
import { deleteStaffMember, updateStaffMember } from "@/services/staff.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiPermission("staff.manage");
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateStaffSchema.parse(body);
    const member = await updateStaffMember(
      session,
      id,
      parsed
    );
    return NextResponse.json({ member });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiPermission("staff.manage");
    const { id } = await context.params;
    if (id === session.userId) {
      throw new ForbiddenError("You cannot delete your own account.");
    }
    await deleteStaffMember(session, id);
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
