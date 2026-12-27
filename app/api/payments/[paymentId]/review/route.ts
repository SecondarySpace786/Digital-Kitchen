import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireApiPermission } from "@/lib/tenant";
import { reviewGuestPayment } from "@/services/operations.service";

const schema = z.object({ approve: z.boolean() });

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  try {
    const session = await requireApiPermission("payments.process");
    const { paymentId } = await context.params;
    const { approve } = schema.parse(await request.json());
    const result = await reviewGuestPayment(session.restaurantId, session.userId, paymentId, approve);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
