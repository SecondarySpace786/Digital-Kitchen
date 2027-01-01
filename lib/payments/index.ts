import "server-only";
import type { Payment, Prisma } from "@prisma/client";
import { cxReady } from "@/services/cx/ready";
import { raiseAlerts } from "@/services/cx/alert.service";
import { sumMoney, toMinor } from "@/lib/finance/money";
import { inBackground } from "@/lib/background";
import { payfastGateway, safepayGateway } from "@/lib/payments/local-gateways";
import { stripeGateway } from "@/lib/payments/stripe";
import type {
  GatewayPaymentStatus,
  PaymentGateway,
  PaymentProviderId,
} from "@/lib/payments/types";
import { prisma } from "@/lib/prisma";
import { newReceiptNumber } from "@/lib/receipt-number";
import { sendWhatsAppAlert } from "@/lib/whatsapp";
import { settleOrder } from "@/services/dining-session.service";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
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

interface GatewayResult {
  provider: PaymentProviderId;
  providerReference: string;
  eventId?: string | null;
  orderId?: string | null;
  status: GatewayPaymentStatus;
  amount?: number | null;
  payerEmail?: string | null;
  isTestMode: boolean;
}

/**
 * Finds the payment a gateway result belongs to. Call it with the order locked.
 * Money received on an older checkout page still counts for the order's open payment.
 */
async function findGatewayPayment(tx: Prisma.TransactionClient, orderId: string, result: GatewayResult) {
  const provider = result.provider.toUpperCase();
  const own = await tx.payment.findFirst({ where: { orderId, providerReference: result.providerReference } });
  if (own || result.status === "FAILED" || result.status === "PENDING") return own;
  // Stripe reports a refund by its charge, which names the order but not the checkout page.
  const status = result.status === "REFUNDED" ? "SUCCEEDED" : "PENDING";
  return tx.payment.findFirst({ where: { orderId, provider, status }, orderBy: { createdAt: "desc" } });
}

async function creditPayment(tx: Prisma.TransactionClient, order: { id: string; restaurantId: string; orderNumber: string; totalAmount: Prisma.Decimal; guestEmail: string | null }, existing: Payment | null, result: GatewayResult) {
  const email = result.payerEmail || order.guestEmail || null;
  const provider = result.provider.toUpperCase();
  const amount = result.amount && result.amount > 0 ? result.amount : Number(existing?.amount ?? order.totalAmount);
  const paid = await tx.payment.aggregate({ where: { orderId: order.id, status: "SUCCEEDED" }, _sum: { amount: true } });
  const paidTwice = toMinor(sumMoney([paid._sum.amount ?? 0, amount])) > toMinor(order.totalAmount);
  const saved = {
    status: "SUCCEEDED" as const,
    providerReference: result.providerReference,
    providerEventId: result.eventId ?? undefined,
    payerEmail: email ?? undefined,
    amount,
    totalPaid: amount,
  };
  const payment = existing
    ? await tx.payment.update({ where: { id: existing.id }, data: saved })
    : await tx.payment.create({
        data: { ...saved, restaurantId: order.restaurantId, orderId: order.id, tipAmount: 0, method: "CARD", provider, isTestMode: result.isTestMode },
      });
  if (paidTwice) {
    // The customer really was charged again, so it is recorded and shown to staff, never hidden.
    console.error("[ORDER_PAID_TWICE]", order.id, payment.id);
    if (await cxReady()) {
      await raiseAlerts(order.restaurantId, [{
        key: `paid-twice:${payment.id}`, audience: ["OWNER", "BILLING"], severity: "urgent", href: "/dashboard/payments",
        title: "An order was paid twice", message: `Order ${order.orderNumber} received more than its total. Check the payments and refund what was paid twice.`,
      }], tx);
    }
  }
  await tx.delivery.updateMany({ where: { orderId: order.id }, data: { paymentStatus: "SUCCEEDED" } });
  const receipt = await tx.digitalReceipt.create({
    data: {
      restaurantId: order.restaurantId,
      orderId: order.id,
      paymentId: payment.id,
      receiptNumber: newReceiptNumber(),
      recipientEmail: email,
      payload: { orderNumber: order.orderNumber, amount, totalPaid: amount, method: "CARD", provider, providerReference: result.providerReference },
    },
  });
  await settleOrder(tx, order.id);
  return { paymentId: payment.id, receiptId: receipt.id, email, amount };
}

async function refundCredited(tx: Prisma.TransactionClient, payment: Payment) {
  await tx.payment.update({ where: { id: payment.id }, data: { status: "REFUNDED" } });
  if (!(await tx.payment.count({ where: { orderId: payment.orderId, status: "SUCCEEDED" } }))) {
    await tx.delivery.updateMany({ where: { orderId: payment.orderId }, data: { paymentStatus: "REFUNDED" } });
  }
  await syncOrderLoyalty(tx, payment.orderId);
}

/**
 * Records a verified result from the payment gateway. Repeated events, and an event that
 * arrives together with the customer's return, are counted once.
 */
export async function recordVerifiedGatewayPayment(result: GatewayResult) {
  const known = await prisma.payment.findFirst({
    where: { OR: [{ providerReference: result.providerReference }, ...(result.eventId ? [{ providerEventId: result.eventId }] : [])] },
    select: { orderId: true },
  });
  const orderId = known?.orderId ?? result.orderId;
  const order = orderId
    ? await prisma.order.findUnique({
        where: { id: orderId },
        include: { restaurant: { select: { name: true, currency: true, whatsappAlertPhone: true } } },
      })
    : null;
  if (!order) {
    console.warn("[PAYMENT_WEBHOOK_ORPHAN]", result.provider, result.status);
    return { deduplicated: false, skipped: true };
  }

  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;
    const existing = await findGatewayPayment(tx, order.id, result);

    if (result.status === "SUCCEEDED") {
      // Opening an old return link again must not turn a refunded payment back into a paid one.
      if (existing?.status === "SUCCEEDED" || existing?.status === "REFUNDED") return { paymentId: existing.id, repeated: true as const };
      return { ...(await creditPayment(tx, order, existing, result)), repeated: false as const };
    }
    if (!existing) return null;
    if (result.status === "REFUNDED" && existing.status === "SUCCEEDED") {
      await refundCredited(tx, existing);
      return { paymentId: existing.id };
    }
    if (result.status === "FAILED" && existing.status === "PENDING") {
      await tx.payment.update({ where: { id: existing.id }, data: { status: "FAILED" } });
      if (!(await tx.payment.count({ where: { orderId: order.id, status: "SUCCEEDED" } }))) {
        await tx.delivery.updateMany({ where: { orderId: order.id }, data: { paymentStatus: "FAILED" } });
      }
      return { paymentId: existing.id };
    }
    return { paymentId: existing.id, repeated: true as const };
  }, { timeout: 15_000, maxWait: 10_000 });

  if (!outcome) return { deduplicated: false, skipped: true };
  if (outcome.repeated) return { deduplicated: true, paymentId: outcome.paymentId };
  if ("receiptId" in outcome) {
    const { receiptId, email, amount } = outcome;
    inBackground("ONLINE_PAYMENT_RECEIPT", () => emailReceiptAfterPayment(receiptId, email));
    inBackground("ONLINE_PAYMENT_ALERT", () =>
      sendWhatsAppAlert(
        order.restaurantId,
        `💳 Online Payment Confirmed (${result.provider.toUpperCase()})\nRestaurant: ${order.restaurant.name}\nOrder: ${order.orderNumber}\nAmount: ${order.restaurant.currency} ${amount.toFixed(2)}`,
        order.restaurant.whatsappAlertPhone || undefined
      )
    );
  }
  return { deduplicated: false, paymentId: outcome.paymentId, status: result.status };
}
