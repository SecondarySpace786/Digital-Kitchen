import { sendDigitalReceiptEmail } from "@/lib/email";
import { payfastGateway, safepayGateway } from "@/lib/payments/local-gateways";
import { stripeGateway } from "@/lib/payments/stripe";
import type {
  GatewayPaymentStatus,
  PaymentGateway,
  PaymentProviderId,
} from "@/lib/payments/types";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppAlert } from "@/lib/whatsapp";

const GATEWAYS: Record<PaymentProviderId, PaymentGateway> = {
  stripe: stripeGateway,
  safepay: safepayGateway,
  payfast: payfastGateway,
};

export function getActivePaymentProviderId(): PaymentProviderId {
  const raw = process.env.PAYMENT_PROVIDER?.trim().toLowerCase();
  if (raw === "safepay" || raw === "payfast" || raw === "stripe") {
    return raw;
  }
  return "stripe";
}

export function getPaymentGateway(providerId?: PaymentProviderId): PaymentGateway {
  return GATEWAYS[providerId ?? getActivePaymentProviderId()];
}

export function isOnlinePaymentConfigured(): boolean {
  return getPaymentGateway().isConfigured();
}

/**
 * Idempotently records or updates a verified payment gateway event in
 * PostgreSQL (via Prisma). Duplicate webhook deliveries or repeated redirect
 * verifications will never double-credit an order.
 */
export async function recordVerifiedGatewayPayment(params: {
  provider: PaymentProviderId;
  providerReference: string;
  eventId?: string | null;
  orderId?: string | null;
  status: GatewayPaymentStatus;
  amount?: number | null;
  payerEmail?: string | null;
  isTestMode: boolean;
}) {
  // 1. Idempotency check by webhook eventId
  if (params.eventId) {
    const existingEvent = await prisma.payment.findUnique({
      where: { providerEventId: params.eventId },
      select: { id: true, status: true },
    });
    if (existingEvent) {
      return { deduplicated: true, paymentId: existingEvent.id };
    }
  }

  // 2. Locate existing Payment by providerReference or fallback to orderId
  const existingPayment = await prisma.payment.findFirst({
    where: {
      OR: [
        { providerReference: params.providerReference },
        ...(params.orderId
          ? [
              {
                orderId: params.orderId,
                provider: params.provider.toUpperCase(),
                status: "PENDING" as const,
              },
            ]
          : []),
      ],
    },
  });

  const targetOrderId = existingPayment?.orderId ?? params.orderId;
  if (!targetOrderId) {
    console.warn(
      "[PAYMENT_WEBHOOK_ORPHAN]",
      params.provider,
      params.providerReference
    );
    return { deduplicated: false, skipped: true };
  }

  const order = await prisma.order.findUnique({
    where: { id: targetOrderId },
    include: {
      restaurant: {
        select: {
          id: true,
          name: true,
          currency: true,
          whatsappAlertPhone: true,
        },
      },
      items: {
        select: {
          nameSnapshot: true,
          quantity: true,
          unitPrice: true,
        },
      },
      delivery: { select: { id: true } },
    },
  });

  if (!order) {
    return { deduplicated: false, skipped: true };
  }

  // Prevent re-processing an already SUCCEEDED payment unless it is a REFUNDED transition
  if (
    existingPayment?.status === "SUCCEEDED" &&
    params.status === "SUCCEEDED"
  ) {
    return { deduplicated: true, paymentId: existingPayment.id };
  }

  const amountToSave =
    typeof params.amount === "number" && params.amount > 0
      ? params.amount
      : Number(order.totalAmount);
  const receiptNumber = `RCP-${Date.now().toString(36).toUpperCase().slice(-7)}`;
  const recipientEmail = params.payerEmail || order.guestEmail || null;

  const updated = await prisma.$transaction(async (tx) => {
    const payment = existingPayment
      ? await tx.payment.update({
          where: { id: existingPayment.id },
          data: {
            status: params.status,
            providerReference: params.providerReference,
            ...(params.eventId ? { providerEventId: params.eventId } : {}),
            ...(recipientEmail ? { payerEmail: recipientEmail } : {}),
            ...(params.status === "SUCCEEDED"
              ? { receiptSentAt: new Date() }
              : {}),
          },
        })
      : await tx.payment.create({
          data: {
            restaurantId: order.restaurantId,
            orderId: order.id,
            amount: amountToSave,
            tipAmount: 0,
            totalPaid: amountToSave,
            method: "CARD",
            provider: params.provider.toUpperCase(),
            providerReference: params.providerReference,
            providerEventId: params.eventId || null,
            isTestMode: params.isTestMode,
            status: params.status,
            payerEmail: recipientEmail,
            receiptSentAt: params.status === "SUCCEEDED" ? new Date() : null,
          },
        });

    if (
      (params.status === "SUCCEEDED" ||
        params.status === "REFUNDED" ||
        params.status === "FAILED") &&
      order.delivery?.id
    ) {
      await tx.delivery.update({
        where: { id: order.delivery.id },
        data: { paymentStatus: params.status },
      });
    }

    if (params.status === "SUCCEEDED") {
      await tx.digitalReceipt.create({
        data: {
          restaurantId: order.restaurantId,
          orderId: order.id,
          paymentId: payment.id,
          receiptNumber,
          recipientEmail,
          emailedAt: recipientEmail ? new Date() : null,
          payload: {
            orderNumber: order.orderNumber,
            amount: amountToSave,
            totalPaid: amountToSave,
            method: "CARD",
            provider: params.provider.toUpperCase(),
            providerReference: params.providerReference,
          },
        },
      });
    }

    return payment;
  });

  if (params.status === "SUCCEEDED") {
    if (recipientEmail) {
      void sendDigitalReceiptEmail({
        to: recipientEmail,
        restaurantName: order.restaurant.name,
        currency: order.restaurant.currency,
        receiptNumber,
        orderNumber: order.orderNumber,
        amount: amountToSave,
        tipAmount: 0,
        totalPaid: amountToSave,
        method: "CARD",
        subtotal: Number(order.subtotal),
        taxAmount: Number(order.taxAmount),
        items: order.items.map((i) => ({
          name: i.nameSnapshot,
          quantity: i.quantity,
          unitPrice: Number(i.unitPrice),
          totalPrice: Number(i.unitPrice) * i.quantity,
        })),
      });
    }

    void sendWhatsAppAlert(
      `💳 Online Payment Confirmed (${params.provider.toUpperCase()})\nRestaurant: ${order.restaurant.name}\nOrder: ${order.orderNumber}\nAmount: ${order.restaurant.currency} ${amountToSave.toFixed(2)}`,
      order.restaurant.whatsappAlertPhone || undefined
    );
  }

  return { deduplicated: false, paymentId: updated.id, status: updated.status };
}
