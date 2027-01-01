import "server-only";
import crypto from "node:crypto";
import { AppError } from "@/lib/errors";
import { fetchOutside } from "@/lib/outside";
import type {
  CheckoutSessionResult,
  CreateCheckoutSessionInput,
  GatewayPaymentStatus,
  PaymentGateway,
  VerifiedPaymentEvent,
} from "@/lib/payments/types";

const STRIPE_API_BASE = "https://api.stripe.com/v1";
const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "UGX",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
]);

function toStripeMinorUnits(amount: number, currency: string): number {
  const upper = currency.toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(upper)) {
    return Math.round(amount);
  }
  return Math.round(amount * 100);
}

const fromStripeMinorUnits = (amount: number, currency: string) =>
  ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? amount : Number((amount / 100).toFixed(2));

function getStripeSecretKey(): string | null {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  return key || null;
}

function parseStripeSignatureHeader(header: string): {
  timestamp: string;
  signatures: string[];
} | null {
  const parts = header.split(",").map((p) => p.trim());
  let timestamp = "";
  const signatures: string[] = [];

  for (const part of parts) {
    const [k, v] = part.split("=");
    if (k === "t" && v) timestamp = v;
    if (k === "v1" && v) signatures.push(v);
  }

  if (!timestamp || signatures.length === 0) return null;
  return { timestamp, signatures };
}

export const stripeGateway: PaymentGateway = {
  id: "stripe",
  displayName: "Stripe",

  isConfigured(): boolean {
    return Boolean(getStripeSecretKey());
  },

  async createCheckoutSession(
    input: CreateCheckoutSessionInput
  ): Promise<CheckoutSessionResult> {
    const secretKey = getStripeSecretKey();
    if (!secretKey) {
      throw new AppError(
        "Stripe is not configured on this server.",
        400,
        "STRIPE_NOT_CONFIGURED"
      );
    }

    const currency = (input.currency || "USD").toLowerCase();
    const form = new URLSearchParams();
    form.set("mode", "payment");
    form.set("success_url", input.successUrl);
    form.set("cancel_url", input.cancelUrl);
    form.set("client_reference_id", input.orderId);
    form.set("metadata[orderId]", input.orderId);
    form.set("metadata[orderNumber]", input.orderNumber);
    form.set("metadata[restaurantId]", input.restaurantId);
    // Copied by Stripe to the charge, so that a refund made at Stripe can be matched to the order.
    form.set("payment_intent_data[metadata][orderId]", input.orderId);
    if (input.customerEmail) {
      form.set("customer_email", input.customerEmail);
    }

    // Charge the exact server-computed order total as a single verified line
    // (or itemized + fee summary) so tax and delivery fee match to the cent.
    form.set(
      "line_items[0][price_data][currency]",
      currency
    );
    form.set(
      "line_items[0][price_data][unit_amount]",
      String(toStripeMinorUnits(input.amount, currency))
    );
    form.set(
      "line_items[0][price_data][product_data][name]",
      `${input.restaurantName} — Order #${input.orderNumber}`
    );
    if (input.items.length > 0) {
      const summary = input.items
        .map((i) => `${i.quantity}x ${i.name}`)
        .join(", ")
        .slice(0, 220);
      form.set(
        "line_items[0][price_data][product_data][description]",
        summary
      );
    }
    form.set("line_items[0][quantity]", "1");

    const body = form.toString();
    const res = await fetchOutside("The payment provider", `${STRIPE_API_BASE}/checkout/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        // Two clicks at once open the same page.
        "Idempotency-Key": crypto.createHash("sha256").update(`${body}|${input.replaces ?? ""}`).digest("hex"),
      },
      body,
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.id || !json?.url) {
      console.error("[STRIPE_CHECKOUT_ERROR]", res.status, json?.error?.type, json?.error?.code);
      throw new AppError(
        "The payment page could not be opened. Please try again or pay another way.",
        502,
        "STRIPE_CHECKOUT_FAILED"
      );
    }

    return {
      provider: "stripe",
      sessionId: json.id as string,
      checkoutUrl: json.url as string,
      isTestMode: !secretKey.startsWith("sk_live_"),
    };
  },

  verifyWebhook(
    rawBody: string,
    signatureHeader: string | null
  ): VerifiedPaymentEvent | null {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!webhookSecret || !signatureHeader) {
      return null;
    }

    const parsed = parseStripeSignatureHeader(signatureHeader);
    if (!parsed) return null;

    // 5-minute replay protection window
    const timestampSec = Number(parsed.timestamp);
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !Number.isFinite(timestampSec) ||
      Math.abs(nowSec - timestampSec) > 300
    ) {
      console.warn("[STRIPE_WEBHOOK_EXPIRED_TIMESTAMP]");
      return null;
    }

    const signedPayload = `${parsed.timestamp}.${rawBody}`;
    const expectedSig = crypto
      .createHmac("sha256", webhookSecret)
      .update(signedPayload, "utf8")
      .digest("hex");

    const expectedBuf = Buffer.from(expectedSig, "utf8");
    const valid = parsed.signatures.some((sig) => {
      const sigBuf = Buffer.from(sig, "utf8");
      return (
        sigBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(sigBuf, expectedBuf)
      );
    });

    if (!valid) {
      console.warn("[STRIPE_WEBHOOK_INVALID_SIGNATURE]");
      return null;
    }

    let event: {
      id?: string;
      type?: string;
      livemode?: boolean;
      data?: {
        object?: {
          id?: string;
          payment_intent?: string;
          client_reference_id?: string;
          customer_details?: { email?: string };
          customer_email?: string;
          amount_total?: number;
          amount?: number;
          payment_status?: string;
          refunded?: boolean;
          currency?: string;
          metadata?: Record<string, string>;
        };
      };
    };

    try {
      event = JSON.parse(rawBody);
    } catch {
      return null;
    }

    const eventId = event.id;
    const obj = event.data?.object;
    if (!eventId || !event.type || !obj?.id) return null;

    let status: GatewayPaymentStatus | null = null;
    switch (event.type) {
      case "checkout.session.completed":
        // Slow methods, such as bank debits, finish the page before the money arrives.
        status = obj.payment_status === "unpaid" ? "PENDING" : "SUCCEEDED";
        break;
      case "checkout.session.async_payment_succeeded":
        status = "SUCCEEDED";
        break;
      case "checkout.session.async_payment_failed":
      case "checkout.session.expired":
        status = "FAILED";
        break;
      case "checkout.session.async_payment_pending":
        status = "PENDING";
        break;
      case "charge.refunded":
        // Part refunds are recorded by staff, who know what they were for.
        if (!obj.refunded) return null;
        status = "REFUNDED";
        break;
      default:
        return null;
    }

    const orderId =
      obj.metadata?.orderId ?? obj.client_reference_id ?? null;
    const rawAmount = obj.amount_total ?? obj.amount ?? null;
    const currency = obj.currency ? obj.currency.toUpperCase() : null;
    const normalizedAmount =
      typeof rawAmount === "number" && currency
        ? fromStripeMinorUnits(rawAmount, currency)
        : null;

    return {
      eventId,
      provider: "stripe",
      status,
      providerReference: obj.id,
      orderId,
      amount: normalizedAmount,
      currency,
      payerEmail: obj.customer_details?.email ?? obj.customer_email ?? null,
      isTestMode: !event.livemode,
    };
  },

  async retrieveCheckoutSession(sessionId: string) {
    const secretKey = getStripeSecretKey();
    if (!secretKey) return null;

    const res = await fetchOutside(
      "The payment provider",
      `${STRIPE_API_BASE}/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        headers: { Authorization: `Bearer ${secretKey}` },
      }
    );
    if (!res.ok) return null;

    const json = await res.json().catch(() => null);
    if (!json?.id) return null;

    let status: GatewayPaymentStatus = "PENDING";
    if (json.payment_status === "paid") status = "SUCCEEDED";
    else if (json.status === "expired") status = "FAILED";

    return {
      status,
      providerReference: json.id as string,
      orderId: (json.metadata?.orderId ?? json.client_reference_id ?? null) as
        | string
        | null,
      payerEmail: (json.customer_details?.email ??
        json.customer_email ??
        null) as string | null,
      isTestMode: !secretKey.startsWith("sk_live_"),
      openUrl: json.status === "open" ? (json.url as string | null) : null,
      amount: typeof json.amount_total === "number" ? fromStripeMinorUnits(json.amount_total, String(json.currency)) : null,
    };
  },

  async expireCheckoutSession(sessionId: string) {
    const secretKey = getStripeSecretKey();
    if (!secretKey) return;
    await fetchOutside("The payment provider", `${STRIPE_API_BASE}/checkout/sessions/${encodeURIComponent(sessionId)}/expire`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secretKey}` },
    });
  },
};
