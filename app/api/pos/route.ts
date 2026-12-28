import { connection, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/errors";
import { requireTenantApiSession } from "@/lib/tenant";
import {
  cancelHeldPosOrder,
  createPosOrder,
  getPosBootstrapData,
} from "@/services/pos.service";

const itemSchema = z.object({
  menuItemId: z.string().nullable().optional(),
  comboDealId: z.string().nullable().optional(),
  name: z.string().min(1).max(160),
  unitPrice: z.number().min(0),
  quantity: z.number().int().min(1).max(99),
  variantName: z.string().nullable().optional(),
  variantDelta: z.number().optional(),
  modifiers: z
    .array(z.object({ name: z.string(), priceDelta: z.number() }))
    .optional(),
  notes: z.string().max(250).nullable().optional(),
});

const paymentSchema = z.object({
  method: z.enum([
    "CASH",
    "BANK_TRANSFER",
    "CARD",
    "APPLE_PAY",
    "GOOGLE_PAY",
    "EASYPAISA",
    "JAZZCASH",
  ]),
  amount: z.number().positive(),
  tipAmount: z.number().min(0).optional(),
  splitLabel: z.string().max(40).optional(),
});

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("cancel_hold"),
    orderId: z.string().min(1),
  }),
  z.object({
    action: z.literal("create_order"),
    orderType: z.enum(["DINE_IN", "TAKEAWAY", "DELIVERY"]).default("DINE_IN"),
    mode: z.enum(["HOLD", "SEND_TO_KITCHEN", "CHECKOUT"]),
    tableId: z.string().nullable().optional(),
    customerId: z.string().nullable().optional(),
    guestName: z.string().max(100).nullable().optional(),
    guestEmail: z.string().email().nullable().optional().or(z.literal("")),
    deliveryAddress: z.string().max(250).nullable().optional(),
    deliveryPhone: z.string().max(40).nullable().optional(),
    deliveryFee: z.number().min(0).optional(),
    discountType: z.enum(["NONE", "FIXED", "PERCENT"]).optional(),
    discountValue: z.number().min(0).optional(),
    discountReason: z.string().max(120).nullable().optional(),
    loyaltyDiscount: z.number().min(0).optional(),
    tipAmount: z.number().min(0).optional(),
    notes: z.string().max(300).nullable().optional(),
    holdReference: z.string().max(80).nullable().optional(),
    existingOrderId: z.string().nullable().optional(),
    items: z.array(itemSchema).min(1),
    payments: z.array(paymentSchema).optional(),
  }),
]);

export async function GET() {
  await connection();
  try {
    const session = await requireTenantApiSession([
      "OWNER",
      "MANAGER",
      "CASHIER",
      "WAITER",
    ]);
    const data = await getPosBootstrapData(session.restaurantId);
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
    const parsed = postSchema.parse(body);

    if (parsed.action === "cancel_hold") {
      const res = await cancelHeldPosOrder(session.restaurantId, parsed.orderId);
      return NextResponse.json(res);
    }

    const result = await createPosOrder(session.restaurantId, session.userId, {
      ...parsed,
      guestEmail: parsed.guestEmail || null,
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
