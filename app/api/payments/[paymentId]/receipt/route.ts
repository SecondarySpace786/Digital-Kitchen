import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import { resendReceiptSchema } from "@/lib/validations/receipt";
import { resendStaffReceipt } from "@/services/receipt.service";

/** Re-sends the receipt email only; no payment is created or changed. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ paymentId: string }> }
) {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
    ]);
    const { paymentId } = await context.params;
    const { email } = resendReceiptSchema.parse(await request.json());
    return NextResponse.json(
      await resendStaffReceipt(session.restaurantId, paymentId, email)
    );
  } catch (error) {
    return handleApiError(error);
  }
}
