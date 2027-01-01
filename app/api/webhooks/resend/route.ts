import { logError } from "@/lib/log";
import { NextRequest, NextResponse } from "next/server";
import { isValidSvixSignature } from "@/lib/receipt/webhook-signature";
import { recordProviderDeliveryEvent } from "@/services/receipt.service";

const EVENT_STATUS: Record<string, "DELIVERED" | "FAILED"> = {
  "email.delivered": "DELIVERED",
  "email.bounced": "FAILED",
  "email.failed": "FAILED",
};

export async function POST(request: NextRequest) {
  const body = await request.text();
  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  const verified =
    !!secret &&
    isValidSvixSignature({
      secret,
      body,
      id: request.headers.get("svix-id") ?? "",
      timestamp: request.headers.get("svix-timestamp") ?? "",
      signatures: request.headers.get("svix-signature") ?? "",
    });
  if (!verified) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
  }

  try {
    const event = JSON.parse(body) as { type?: string; data?: { email_id?: string } };
    const status = EVENT_STATUS[event.type ?? ""];
    if (status && event.data?.email_id) {
      await recordProviderDeliveryEvent(event.data.email_id, status);
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    logError("RESEND_WEBHOOK_ERROR", error);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
