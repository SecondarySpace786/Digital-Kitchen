import { NextRequest, NextResponse } from "next/server";
import {
  processWhatsAppWebhookPayload,
  verifyWhatsAppWebhookChallenge,
  type WhatsAppWebhookPayload,
} from "@/lib/whatsapp";

/**
 * Meta WhatsApp Cloud API Webhook Verification (GET)
 * Expects query params: hub.mode, hub.verify_token, hub.challenge
 */
export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const verification = verifyWhatsAppWebhookChallenge({
    mode,
    token,
    challenge,
  });

  if (!verification.ok) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  return new NextResponse(verification.challenge, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}

/**
 * Meta WhatsApp Cloud API Webhook Events (POST)
 * Receives incoming WhatsApp messages and outbound message status updates.
 */
export async function POST(request: NextRequest) {
  let payload: WhatsAppWebhookPayload;
  try {
    payload = (await request.json()) as WhatsAppWebhookPayload;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const summary = processWhatsAppWebhookPayload(payload);
  return NextResponse.json({ received: true, ...summary }, { status: 200 });
}
