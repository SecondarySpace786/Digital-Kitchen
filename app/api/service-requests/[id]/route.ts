import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { updateServiceRequestStatus } from "@/services/operations.service";

const schema = z.union([
  z.object({ stage: z.enum(["ACKNOWLEDGED", "ON_THE_WAY", "COMPLETED", "CANCELLED"]) }),
  z.object({ status: z.enum(["OPEN", "ACKNOWLEDGED", "RESOLVED"]) }),
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  try {
    const session = await requireApiPermission("orders.serve", "payments.process");
    const { id } = await context.params;
    const body = await request.json();
    const change = schema.parse(body);
    const updated = await updateServiceRequestStatus(
      session,
      id,
      change
    );
    return NextResponse.json({ request: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
