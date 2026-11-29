import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { updateStaffSchema } from "@/lib/validations/restaurant";
import { updateStaffMember } from "@/services/staff.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateStaffSchema.parse(body);
    const member = await updateStaffMember(
      session.restaurantId,
      id,
      session.userId,
      parsed
    );
    return NextResponse.json({ member });
  } catch (error) {
    return handleApiError(error);
  }
}
