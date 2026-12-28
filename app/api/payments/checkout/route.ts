import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isDemoRestaurant } from "@/lib/demo/sandbox";
import { AppError, handleApiError, NotFoundError } from "@/lib/errors";
import {
  getPaymentGateway,
  recordVerifiedGatewayPayment,
} from "@/lib/payments";
import { prisma } from "@/lib/prisma";

const createCheckoutSchema = z.object({
  orderId: z.string().min(1, "orderId is required."),
});

export async function POST(request: NextRequest) {
  try {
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

    // Reuse an existing active PENDING checkout session for the same order if present
    const existingPending = await prisma.payment.findFirst({
      where: {
        orderId: order.id,
        provider: gateway.id.toUpperCase(),
        status: "PENDING",
        providerReference: { not: null },
      },
      orderBy: { createdAt: "desc" },
    });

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
    });

    if (existingPending) {
      await prisma.payment.update({
        where: { id: existingPending.id },
        data: {
          providerReference: session.sessionId,
          isTestMode: session.isTestMode,
        },
      });
    } else {
      await prisma.payment.create({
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
    }

    return NextResponse.json(session);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(request: NextRequest) {
  try {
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
