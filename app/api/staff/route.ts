import { NextRequest, NextResponse, connection } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { createEmployeeSchema } from "@/lib/validations/employee";
import { createStaffMember, listStaffMembers } from "@/services/staff.service";

export async function GET() {
  await connection();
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
    const input = createEmployeeSchema.parse(await request.json());
    return NextResponse.json(await createStaffMember(session, input), { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
