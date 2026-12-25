import { connection, NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { resendReceiptSchema } from "@/lib/validations/receipt";
import { resendGuestReceipt } from "@/services/receipt.service";

/** Re-sends the receipt email only; no payment is created or changed. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; token: string; receiptId: string }> }
) {
  await connection();
  try {
    const { slug, token, receiptId } = await context.params;
    const { email } = resendReceiptSchema.parse(await request.json());
    return NextResponse.json(await resendGuestReceipt(slug, token, receiptId, email));
  } catch (error) {
    return handleApiError(error);
  }
}
