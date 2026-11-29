import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { updateServiceRequestStatus } from "@/services/operations.service";

const schema = z.object({
  status: z.enum(["OPEN", "ACKNOWLEDGED", "RESOLVED"]),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "WAITER",
      "CASHIER",
    ]);
    const { id } = await context.params;
    const body = await request.json();
    const { status } = schema.parse(body);
    const updated = await updateServiceRequestStatus(
      session.restaurantId!,
      session.userId,
      id,
      status
    );
    return NextResponse.json({ request: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
