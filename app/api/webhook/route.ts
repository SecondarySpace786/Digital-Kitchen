import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  processWhatsAppWebhookPayload,
  verifyWhatsAppWebhookChallenge,
  type WhatsAppWebhookPayload,
} from "@/lib/whatsapp";

/** Without WHATSAPP_APP_SECRET nobody can prove who is calling, so production refuses. */
function isSignedByMeta(body: string, header: string | null) {
  const secret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!secret) return process.env.NODE_ENV !== "production";
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(body).digest("hex")}`);
  const actual = Buffer.from(header ?? "");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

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
  const raw = await request.text();
  if (!isSignedByMeta(raw, request.headers.get("x-hub-signature-256"))) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  let payload: WhatsAppWebhookPayload;
  try {
    payload = JSON.parse(raw) as WhatsAppWebhookPayload;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const summary = processWhatsAppWebhookPayload(payload);
  return NextResponse.json({ received: true, ...summary }, { status: 200 });
}
