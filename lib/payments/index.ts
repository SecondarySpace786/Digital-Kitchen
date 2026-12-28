import "server-only";
import { payfastGateway, safepayGateway } from "@/lib/payments/local-gateways";
import { stripeGateway } from "@/lib/payments/stripe";
import type {
  GatewayPaymentStatus,
  PaymentGateway,
  PaymentProviderId,
} from "@/lib/payments/types";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppAlert } from "@/lib/whatsapp";
import { settleOrder } from "@/services/dining-session.service";
import { emailReceiptAfterPayment } from "@/services/receipt.service";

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

  const { updated, receiptId, duplicate } = await prisma.$transaction(async (tx) => {
    // The webhook and the return page can arrive together; only one may credit the payment.
    if (existingPayment && params.status === "SUCCEEDED") {
      const claimed = await tx.payment.updateMany({
        where: { id: existingPayment.id, status: { not: "SUCCEEDED" } },
        data: { status: "SUCCEEDED" },
      });
      if (claimed.count === 0) return { updated: existingPayment, receiptId: null, duplicate: true };
    }

    const payment = existingPayment
      ? await tx.payment.update({
          where: { id: existingPayment.id },
          data: {
            status: params.status,
            providerReference: params.providerReference,
            ...(params.eventId ? { providerEventId: params.eventId } : {}),
            ...(recipientEmail ? { payerEmail: recipientEmail } : {}),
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

    let createdReceiptId: string | null = null;
    if (params.status === "SUCCEEDED") {
      const receipt = await tx.digitalReceipt.create({
        data: {
          restaurantId: order.restaurantId,
          orderId: order.id,
          paymentId: payment.id,
          receiptNumber,
          recipientEmail,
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
      createdReceiptId = receipt.id;
      await settleOrder(tx, order.id);
    }

    return { updated: payment, receiptId: createdReceiptId, duplicate: false };
  });

  if (duplicate) return { deduplicated: true, paymentId: updated.id };

  if (params.status === "SUCCEEDED") {
    // Awaited: serverless runtimes may drop work left running after the response.
    if (receiptId) await emailReceiptAfterPayment(receiptId, recipientEmail);

    void sendWhatsAppAlert(
      order.restaurantId,
      `💳 Online Payment Confirmed (${params.provider.toUpperCase()})\nRestaurant: ${order.restaurant.name}\nOrder: ${order.orderNumber}\nAmount: ${order.restaurant.currency} ${amountToSave.toFixed(2)}`,
      order.restaurant.whatsappAlertPhone || undefined
    );
  }

  return { deduplicated: false, paymentId: updated.id, status: updated.status };
}
