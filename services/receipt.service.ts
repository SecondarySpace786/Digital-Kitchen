import "server-only";
import { Prisma } from "@prisma/client";
import { getPublicAppUrl } from "@/lib/app-url";
import { inBackground } from "@/lib/background";
import { sendEmail } from "@/lib/email";
import { AppError, NotFoundError } from "@/lib/errors";
import { logError } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import type { ReceiptDelivery } from "@/lib/receipt/delivery";
import {
  receiptPdfBlocks,
  renderReceiptEmail,
  type ReceiptItem,
  type ReceiptModel,
} from "@/lib/receipt/template";
import { createPdf, pdfResponse } from "@/lib/pdf";
import { discountLines } from "@/services/loyalty/checkout.service";
import { cxReady } from "@/services/cx/ready";
import { resolveGuest, type CookieReader } from "@/services/guest.service";
import { safeTimeZone } from "@/lib/timezone";

const MAX_SEND_ATTEMPTS = 6;
const RESEND_COOLDOWN_MS = 20_000;
const HISTORY_LIMIT = 10;

interface DeliveryRecord extends ReceiptDelivery {
  providerMessageId?: string;
  attempts: number;
  lastAttemptAt: string;
  history: Array<{ at: string; to: string; status: string; reason?: string }>;
}

type Payload = Record<string, unknown> & { delivery?: DeliveryRecord };

const asPayload = (value: Prisma.JsonValue): Payload =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Payload)
    : {};

const toJson = (payload: Payload) => payload as unknown as Prisma.InputJsonValue;

function optionNames(value: Prisma.JsonValue, label: string): string[] {
  const options = Array.isArray(value) ? value : value ? [value] : [];
  return options.flatMap((option) => {
    if (!option || typeof option !== "object" || Array.isArray(option)) return [];
    return typeof option.name === "string" ? [`${label}: ${option.name}`] : [];
  });
}

function absoluteHttpsUrl(url: string | null, baseUrl: string | null): string | null {
  if (!url) return null;
  const absolute = url.startsWith("/") && baseUrl ? `${baseUrl}${url}` : url;
  return absolute.startsWith("https://") ? absolute : null;
}

/** Builds the receipt from stored transaction values, never from the live menu. */
async function loadReceiptModel(receiptId: string): Promise<ReceiptModel> {
  const receipt = await prisma.digitalReceipt.findUnique({
    where: { id: receiptId },
    include: {
      restaurant: true,
      payment: true,
      order: {
        include: {
          items: { orderBy: { createdAt: "asc" } },
          table: { select: { number: true } },
          delivery: { select: { customerName: true } },
          payments: { where: { status: "SUCCEEDED" } },
          loyaltyTransactions: { where: { pointsDelta: { lt: 0 } }, take: 1 },
        },
      },
    },
  });
  if (!receipt?.payment) throw new NotFoundError("Receipt not found.");

  const { restaurant, order, payment } = receipt;
  const orderTotal = Number(order.totalAmount);
  const discounts = await discountLines([order.id]);
  const paidUpToThisReceipt = order.payments
    .filter((p) => p.createdAt <= payment.createdAt)
    .reduce((sum, p) => sum + Number(p.amount), 0);
  const appUrl = getPublicAppUrl();

  const items: ReceiptItem[] = order.items.map((item) => ({
    name: item.nameSnapshot,
    details: [
      ...optionNames(item.selectedVariant, "Size/variant"),
      ...optionNames(item.selectedModifiers, "Add-on"),
    ],
    quantity: item.quantity,
    unitPrice: Number(item.unitPrice),
    lineTotal: Number(item.unitPrice) * item.quantity,
  }));

  return {
    restaurant: {
      name: restaurant.name,
      logoUrl: absoluteHttpsUrl(restaurant.logoUrl, appUrl),
      address: restaurant.address,
      phone: restaurant.phone,
      email: restaurant.email,
      taxRegistrationNumber: restaurant.taxRegistrationNumber,
    },
    currency: restaurant.currency,
    receiptNumber: receipt.receiptNumber,
    orderNumber: order.orderNumber,
    customerName: order.guestName ?? order.delivery?.customerName ?? null,
    tableNumber: order.table?.number ?? null,
    orderType: order.orderType,
    method: payment.method,
    billType:
      payment.splitLabel ??
      (Number(payment.amount) < orderTotal - 0.01 ? "Split bill" : "Full Bill"),
    status: paidUpToThisReceipt >= orderTotal - 0.01 ? "Paid in full" : "Partially paid",
    paidAt: new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: safeTimeZone(restaurant.timezone),
    }).format(payment.createdAt),
    items,
    subtotal: Number(order.subtotal),
    taxLabel: restaurant.taxLabel || "Tax",
    taxAmount: Number(order.taxAmount),
    serviceCharge: Number(order.serviceCharge),
    deliveryFee: Number(order.deliveryFee),
    discounts: discounts.length ? discounts : order.loyaltyTransactions.length ? [{ label: "Loyalty discount", amount: Number(order.discountAmount) }] : [],
    discountAmount: Number(order.discountAmount),
    orderTotal,
    billShare: Number(payment.amount),
    tipAmount: Number(payment.tipAmount),
    totalPaid: Number(payment.totalPaid),
    reviewUrl:
      restaurant.publicReviewsEnabled && appUrl
        ? `${appUrl}/reviews/${encodeURIComponent(restaurant.slug)}`
        : null,
  };
}

/**
 * Reserves one send attempt under a row lock, so parallel clicks or retries
 * cannot send twice or exceed the limit.
 */
async function claimAttempt(receiptId: string, recipient: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "DigitalReceipt" WHERE "id" = ${receiptId} FOR UPDATE`;
    const receipt = await tx.digitalReceipt.findUniqueOrThrow({
      where: { id: receiptId },
    });
    const payload = asPayload(receipt.payload);
    const previous = payload.delivery;
    const now = new Date();

    if (previous) {
      if (previous.attempts >= MAX_SEND_ATTEMPTS) {
        throw new AppError(
          "This receipt has reached its resend limit.",
          429,
          "RESEND_LIMIT_REACHED"
        );
      }
      if (now.getTime() - Date.parse(previous.lastAttemptAt) < RESEND_COOLDOWN_MS) {
        throw new AppError(
          "Please wait a few seconds before resending.",
          429,
          "RESEND_TOO_SOON"
        );
      }
    }

    const record: DeliveryRecord = {
      status: "SENDING",
      recipient,
      attempts: (previous?.attempts ?? 0) + 1,
      lastAttemptAt: now.toISOString(),
      history: previous?.history ?? [],
    };
    await tx.digitalReceipt.update({
      where: { id: receiptId },
      data: { recipientEmail: recipient, payload: toJson({ ...payload, delivery: record }) },
    });
    return { payload, record, paymentId: receipt.paymentId, restaurantId: receipt.restaurantId };
  });
}

export async function deliverReceipt(
  receiptId: string,
  recipient: string
): Promise<ReceiptDelivery> {
  const { payload, record, paymentId, restaurantId } = await claimAttempt(receiptId, recipient);

  let result: Awaited<ReturnType<typeof sendEmail>>;
  try {
    const model = await loadReceiptModel(receiptId);
    result = await sendEmail({
      restaurantId,
      to: recipient,
      ...renderReceiptEmail(model),
      fromName: model.restaurant.name,
      logTag: "EMAIL_RECEIPT",
    });
  } catch (error) {
    console.error("[RECEIPT_RENDER_ERROR]", receiptId, error);
    result = { sent: false, reason: "PROVIDER_ERROR" };
  }

  const delivery: DeliveryRecord = {
    ...record,
    status: result.sent ? "ACCEPTED" : "FAILED",
    reason: result.reason,
    providerMessageId: result.messageId,
    history: [
      ...record.history,
      {
        at: record.lastAttemptAt,
        to: recipient,
        status: result.sent ? "ACCEPTED" : "FAILED",
        reason: result.reason,
      },
    ].slice(-HISTORY_LIMIT),
  };

  await prisma.digitalReceipt.update({
    where: { id: receiptId },
    data: {
      payload: toJson({ ...payload, delivery }),
      ...(result.sent ? { emailedAt: new Date() } : {}),
    },
  });
  if (result.sent && paymentId) {
    await prisma.payment.update({
      where: { id: paymentId },
      data: { receiptSentAt: new Date() },
    });
  }

  return { status: delivery.status, recipient, reason: delivery.reason };
}

/** A slow email service must not keep the cashier waiting. The email then goes on in the background. */
const REPLY_WITHIN_MS = 2500;

/** For payment flows: the payment is already recorded, so this never throws. */
export async function emailReceiptAfterPayment(
  receiptId: string,
  recipient: string | null
): Promise<ReceiptDelivery> {
  if (!recipient) return { status: "NOT_REQUESTED", recipient: null };
  const sending = deliverReceipt(receiptId, recipient).catch((error): ReceiptDelivery => {
    logError("RECEIPT_DELIVERY_ERROR", error);
    return { status: "FAILED", recipient, reason: "PROVIDER_ERROR" };
  });
  inBackground("RECEIPT_EMAIL", () => sending);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<ReceiptDelivery>((done) => { timer = setTimeout(() => done({ status: "SENDING", recipient }), REPLY_WITHIN_MS); });
  return Promise.race([sending, slow]).finally(() => clearTimeout(timer));
}

/** Applies a delivery or bounce event reported by the email provider. */
export async function recordProviderDeliveryEvent(
  providerMessageId: string,
  status: "DELIVERED" | "FAILED"
) {
  const receipt = await prisma.digitalReceipt.findFirst({
    where: {
      payload: { path: ["delivery", "providerMessageId"], equals: providerMessageId },
    },
  });
  if (!receipt) return;

  const payload = asPayload(receipt.payload);
  if (!payload.delivery) return;
  const delivery: DeliveryRecord = {
    ...payload.delivery,
    status,
    reason: status === "FAILED" ? "BOUNCED" : undefined,
  };
  await prisma.digitalReceipt.update({
    where: { id: receipt.id },
    data: { payload: toJson({ ...payload, delivery }) },
  });
}

const GUEST_RESEND_WINDOW_MS = 24 * 60 * 60 * 1000;

/** A receipt belongs to whoever placed the order or paid that share, on the browser they used. */
async function findGuestReceipt(slug: string, qrToken: string, receiptId: string, readCookie: CookieReader) {
  const { restaurant, guestKey, ownSessionIds } = await resolveGuest(slug, qrToken, readCookie);
  const paidShare = (await cxReady()) && guestKey ? [{ payment: { share: { payerKey: guestKey } } }] : [];
  const receipt = guestKey && ownSessionIds.length
    ? await prisma.digitalReceipt.findFirst({
        where: {
          id: receiptId,
          restaurantId: restaurant.id,
          order: { diningSessionId: { in: ownSessionIds } },
          OR: [{ order: { guestKey } }, ...paidShare],
        },
        select: { id: true, receiptNumber: true, createdAt: true },
      })
    : null;
  if (!receipt) throw new NotFoundError("Receipt not found. Please ask a staff member.");
  return receipt;
}

export async function resendGuestReceipt(slug: string, qrToken: string, receiptId: string, email: string, readCookie: CookieReader) {
  const receipt = await findGuestReceipt(slug, qrToken, receiptId, readCookie);
  if (receipt.createdAt.getTime() < Date.now() - GUEST_RESEND_WINDOW_MS) {
    throw new AppError("This receipt is too old to email from here. Please ask a staff member.", 409, "RECEIPT_TOO_OLD");
  }
  return deliverReceipt(receipt.id, email);
}

/** The same receipt that is emailed, as a page to print or a PDF to keep. */
export async function renderGuestReceipt(slug: string, qrToken: string, receiptId: string, pdf: boolean, readCookie: CookieReader) {
  const receipt = await findGuestReceipt(slug, qrToken, receiptId, readCookie);
  const model = await loadReceiptModel(receipt.id);
  if (pdf) return pdfResponse(receipt.receiptNumber, createPdf(`Receipt ${receipt.receiptNumber}`, receiptPdfBlocks(model)));
  return new Response(renderReceiptEmail(model).html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'",
    },
  });
}

export async function resendStaffReceipt(
  restaurantId: string,
  paymentId: string,
  email: string
) {
  const receipt = await prisma.digitalReceipt.findFirst({
    where: { paymentId, restaurantId },
    select: { id: true },
  });
  if (!receipt) throw new NotFoundError("No receipt exists for this payment.");
  return deliverReceipt(receipt.id, email);
}

export function readReceiptDelivery(receipt: {
  recipientEmail: string | null;
  payload: Prisma.JsonValue;
  emailedAt: Date | null;
}): ReceiptDelivery {
  const record = asPayload(receipt.payload).delivery;
  if (record) {
    return { status: record.status, recipient: record.recipient, reason: record.reason };
  }
  // Older rows stamped emailedAt even when sending failed, so it proves nothing.
  return { status: "NOT_REQUESTED", recipient: receipt.recipientEmail };
}
