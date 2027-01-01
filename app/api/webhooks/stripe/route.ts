import { logError } from "@/lib/log";
import { NextRequest, NextResponse } from "next/server";
import { recordVerifiedGatewayPayment } from "@/lib/payments";
import { stripeGateway } from "@/lib/payments/stripe";

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const signature = request.headers.get("stripe-signature");

  const event = stripeGateway.verifyWebhook(rawBody, signature);
  if (!event) {
    return NextResponse.json(
      { error: "Invalid or unverified Stripe webhook signature." },
      { status: 400 }
    );
  }

  try {
    const result = await recordVerifiedGatewayPayment({
      provider: event.provider,
      providerReference: event.providerReference,
      eventId: event.eventId,
      orderId: event.orderId,
      status: event.status,
      amount: event.amount,
      payerEmail: event.payerEmail,
      isTestMode: event.isTestMode,
    });

    return NextResponse.json({ received: true, ...result });
  } catch (error) {
    logError("STRIPE_WEBHOOK_PROCESSING_ERROR", error);
    return NextResponse.json(
      { error: "Webhook processing failed." },
      { status: 500 }
    );
  }
}
