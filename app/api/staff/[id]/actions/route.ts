import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { employeeActionSchema, type EmployeeAction } from "@/lib/validations/employee";
import { revokeSessions, sendInvitation, setCredentials } from "@/services/credential.service";
import { findMember, setStaffActive } from "@/services/staff.service";
import type { Actor } from "@/lib/staff-guard";

function run(actor: Actor, id: string, input: EmployeeAction) {
  switch (input.action) {
    case "set-credentials":
      return setCredentials(actor, id, input);
    case "invite":
      return sendInvitation(actor, id);
    case "revoke-sessions":
      return revokeSessions(actor, id);
    case "deactivate":
      return setStaffActive(actor, id, false);
    case "reactivate":
      return setStaffActive(actor, id, true);
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiPermission("staff.manage");
    const { id } = await context.params;
    const input = employeeActionSchema.parse(await request.json());
    const result = await run(session, id, input);
    return NextResponse.json({
      invitation: input.action === "invite" ? result : null,
      member: await findMember(session.restaurantId, id),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
