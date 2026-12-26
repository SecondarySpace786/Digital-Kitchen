import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { createStaffSchema } from "@/lib/validations/restaurant";
import { createStaffMember, listStaffMembers } from "@/services/staff.service";

export async function GET() {
  try {
    const session = await requireApiPermission("staff.view");
    const staff = await listStaffMembers(session.restaurantId);
    return NextResponse.json({ staff });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiPermission("staff.manage");
    const body = await request.json();
    const parsed = createStaffSchema.parse(body);
    const member = await createStaffMember(
      session,
      parsed
    );
    return NextResponse.json({ member }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
