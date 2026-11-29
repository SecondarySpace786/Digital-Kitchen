import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { createStaffSchema } from "@/lib/validations/restaurant";
import { createStaffMember, listStaffMembers } from "@/services/staff.service";

export async function GET() {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const staff = await listStaffMembers(session.restaurantId);
    return NextResponse.json({ staff });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireTenantApiSession(["OWNER", "MANAGER"]);
    const body = await request.json();
    const parsed = createStaffSchema.parse(body);
    const member = await createStaffMember(
      session.restaurantId,
      session.userId,
      parsed
    );
    return NextResponse.json({ member }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
