import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import {
  listPaymentsAndBills,
  recordTablePayment,
} from "@/services/operations.service";

const createPaymentSchema = z.object({
  orderId: z.string().trim().min(1),
  amount: z.coerce.number().positive(),
  tipAmount: z.coerce.number().min(0).default(0),
  method: z.enum([
    "CASH",
    "BANK_TRANSFER",
    "CARD",
    "APPLE_PAY",
    "GOOGLE_PAY",
    "EASYPAISA",
    "JAZZCASH",
  ]),
  splitLabel: z.string().trim().max(40).optional().or(z.literal("")),
  payerEmail: z
    .string()
    .trim()
    .email()
    .optional()
    .or(z.literal("")),
});

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
    ]);
    if (!session.restaurantId) {
      return NextResponse.json({ bills: [], payments: [] });
    }
    const data = await listPaymentsAndBills(session.restaurantId);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
    ]);
    const body = await request.json();
    const parsed = createPaymentSchema.parse(body);
    const result = await recordTablePayment(
      session.restaurantId!,
      session.userId,
      parsed
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
