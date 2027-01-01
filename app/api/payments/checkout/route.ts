import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isDemoRestaurant } from "@/lib/demo/sandbox";
import { AppError, handleApiError, NotFoundError } from "@/lib/errors";
import {
  getPaymentGateway,
  recordVerifiedGatewayPayment,
} from "@/lib/payments";
import { prisma } from "@/lib/prisma";
import { assertRateLimit, assertSharedLimit, clientIp } from "@/lib/rate-limit";

const createCheckoutSchema = z.object({
  orderId: z.string().min(1, "orderId is required."),
});

export async function POST(request: NextRequest) {
  try {
    await assertSharedLimit(`checkout:${clientIp(request.headers)}`, 30, 10 * 60_000);
    const body = createCheckoutSchema.parse(await request.json());
    const gateway = getPaymentGateway();

    if (!gateway.isConfigured()) {
      throw new AppError(
        `${gateway.displayName} online payment is not configured.`,
        400,
        "ONLINE_PAYMENT_UNAVAILABLE"
      );
    }

    const order = await prisma.order.findUnique({
      where: { id: body.orderId },
      include: {
        restaurant: {
          select: { id: true, name: true, currency: true },
        },
        items: {
          select: { nameSnapshot: true, quantity: true, unitPrice: true },
        },
        payments: {
          where: { status: "SUCCEEDED" },
          select: { id: true },
        },
      },
    });

    if (!order) {
      throw new NotFoundError("Order not found.");
    }
    // A demo order must never reach a real payment gateway.
    if (await isDemoRestaurant(order.restaurantId)) {
      throw new AppError("Online payment is simulated in demo mode. Record it from the Payments page.", 400, "DEMO_SANDBOX");
    }

    if (order.status === "CANCELLED") {
      throw new AppError("This order was cancelled.", 409, "ORDER_CANCELLED");
    }

    if (order.payments.length > 0) {
      throw new AppError(
        "This order has already been paid.",
        409,
        "ORDER_ALREADY_PAID"
      );
    }

    // An open payment page for the same amount is used again, so an order cannot be paid on two pages.
    const existingPending = await prisma.payment.findFirst({
      where: {
        orderId: order.id,
        provider: gateway.id.toUpperCase(),
        status: "PENDING",
        providerReference: { not: null },
      },
      orderBy: { createdAt: "desc" },
    });

    const previous = existingPending?.providerReference ?? null;
    const open = previous ? await gateway.retrieveCheckoutSession?.(previous) : null;
    if (previous && open?.status === "SUCCEEDED") {
      await recordVerifiedGatewayPayment({ provider: gateway.id, providerReference: previous, orderId: order.id, status: "SUCCEEDED", amount: open.amount, payerEmail: open.payerEmail, isTestMode: open.isTestMode });
      throw new AppError("This order has already been paid.", 409, "ORDER_ALREADY_PAID");
    }
    if (previous && open?.openUrl) {
      if (open.amount === Number(order.totalAmount)) {
        return NextResponse.json({ provider: gateway.id, sessionId: previous, checkoutUrl: open.openUrl, isTestMode: open.isTestMode });
      }
      await gateway.expireCheckoutSession?.(previous);
    }

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.trim()?.replace(/\/+$/, "") ||
      request.nextUrl.origin;

    const session = await gateway.createCheckoutSession({
      orderId: order.id,
      orderNumber: order.orderNumber,
      restaurantId: order.restaurantId,
      restaurantName: order.restaurant.name,
      currency: order.restaurant.currency,
      amount: Number(order.totalAmount),
      customerEmail: order.guestEmail,
      items: order.items.map((i) => ({
        name: i.nameSnapshot,
        quantity: i.quantity,
        unitAmount: Number(i.unitPrice),
      })),
      successUrl: `${origin}/delivery/track/${order.id}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${origin}/delivery/track/${order.id}?payment=cancelled`,
      replaces: previous,
    });

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;
      if (await tx.payment.count({ where: { orderId: order.id, providerReference: session.sessionId } })) return;
      const waiting = await tx.payment.updateMany({
        where: { orderId: order.id, provider: gateway.id.toUpperCase(), status: "PENDING" },
        data: { providerReference: session.sessionId, isTestMode: session.isTestMode },
      });
      if (waiting.count) return;
      await tx.payment.create({
        data: {
          restaurantId: order.restaurantId,
          orderId: order.id,
          amount: Number(order.totalAmount),
          tipAmount: 0,
          totalPaid: Number(order.totalAmount),
          method: "CARD",
          provider: gateway.id.toUpperCase(),
          providerReference: session.sessionId,
          isTestMode: session.isTestMode,
          status: "PENDING",
          payerEmail: order.guestEmail,
        },
      });
    });

    return NextResponse.json(session);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    assertRateLimit(`checkout-look:${clientIp(request.headers)}`, 60, 60_000);
    const sessionId = request.nextUrl.searchParams.get("session_id")?.trim();
    const orderId = request.nextUrl.searchParams.get("orderId")?.trim();
    if (!sessionId) {
      throw new AppError("session_id is required.", 400);
    }

    const gateway = getPaymentGateway();
    if (!gateway.isConfigured() || !gateway.retrieveCheckoutSession) {
      return NextResponse.json({ verified: false, reason: "NOT_CONFIGURED" });
    }

    const session = await gateway.retrieveCheckoutSession(sessionId);
    if (!session) {
      return NextResponse.json({ verified: false, reason: "SESSION_NOT_FOUND" });
    }

    if (session.status === "SUCCEEDED" || session.status === "FAILED") {
      await recordVerifiedGatewayPayment({
        provider: gateway.id,
        providerReference: session.providerReference,
        orderId: session.orderId ?? orderId ?? null,
        status: session.status,
        amount: session.amount,
        payerEmail: session.payerEmail,
        isTestMode: session.isTestMode,
      });
    }

    return NextResponse.json({
      verified: true,
      status: session.status,
      provider: gateway.id,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
