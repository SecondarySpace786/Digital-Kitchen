import { formatCurrency } from "@/lib/utils";

export interface EmailOrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice?: number;
}

export interface ReceiptEmailParams {
  to: string;
  restaurantName: string;
  currency: string;
  receiptNumber: string;
  orderNumber: string;
  amount: number;
  tipAmount: number;
  totalPaid: number;
  method: string;
  splitLabel?: string | null;
  tableNumber?: string | null;
  subtotal?: number;
  taxAmount?: number;
  items?: EmailOrderItem[];
}

export interface OrderConfirmationEmailParams {
  to: string;
  restaurantName: string;
  currency: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  orderType: "DELIVERY" | "DINE_IN" | "TAKEAWAY";
  paymentMethod: string;
  deliveryAddress?: string | null;
  tableNumber?: string | null;
  items: EmailOrderItem[];
  subtotal: number;
  taxAmount: number;
  deliveryFee?: number;
  totalAmount: number;
  trackingUrl?: string | null;
}

export interface ReservationConfirmationEmailParams {
  to: string;
  restaurantName: string;
  bookingId: string;
  type: "RESERVATION" | "WAITLIST";
  guestName: string;
  partySize: number;
  reservedFor?: string | null;
  tableNumber?: string | null;
  queuePosition?: number | null;
  notes?: string | null;
}

export interface EmailSendResult {
  sent: boolean;
  reason?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

function getEmailFromAddress(): string {
  return (
    process.env.EMAIL_FROM?.trim() ||
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "TableOS <onboarding@resend.dev>"
  );
}

function renderEmailShell(params: {
  restaurantName: string;
  title: string;
  subtitle: string;
  bodyHtml: string;
  footerNote?: string;
}): string {
  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px 16px; background: #f8f7f4; color: #18181b;">
      <div style="background: #ffffff; border: 1px solid #e4e4e7; border-radius: 16px; padding: 24px;">
        <p style="margin: 0; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #d97706;">
          ${escapeHtml(params.restaurantName)}
        </p>
        <h1 style="margin: 6px 0 0; font-size: 20px; font-weight: 800; color: #18181b;">
          ${escapeHtml(params.title)}
        </h1>
        <p style="margin: 4px 0 18px; font-size: 13px; color: #71717a;">
          ${params.subtitle}
        </p>
        ${params.bodyHtml}
        <p style="margin: 22px 0 0; font-size: 11px; color: #a1a1aa; text-align: center;">
          ${escapeHtml(
            params.footerNote ??
              `Thank you for choosing ${params.restaurantName}!`
          )}
        </p>
      </div>
    </div>
  `;
}

function renderItemsTable(items: EmailOrderItem[], currency: string): string {
  if (!items.length) return "";
  const rows = items
    .map((item) => {
      const lineTotal = item.totalPrice ?? item.unitPrice * item.quantity;
      return `
        <tr>
          <td style="padding: 8px 0; border-bottom: 1px solid #f4f4f5; color: #18181b;">
            <strong>${item.quantity}&times;</strong> ${escapeHtml(item.name)}
          </td>
          <td style="padding: 8px 0; border-bottom: 1px solid #f4f4f5; text-align: right; color: #52525b;">
            ${escapeHtml(formatCurrency(item.unitPrice, currency))}
          </td>
          <td style="padding: 8px 0; border-bottom: 1px solid #f4f4f5; text-align: right; font-weight: 600; color: #18181b;">
            ${escapeHtml(formatCurrency(lineTotal, currency))}
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 14px;">
      <thead>
        <tr>
          <th style="text-align: left; padding: 6px 0; border-bottom: 1px solid #e4e4e7; font-size: 11px; text-transform: uppercase; color: #71717a;">Item</th>
          <th style="text-align: right; padding: 6px 0; border-bottom: 1px solid #e4e4e7; font-size: 11px; text-transform: uppercase; color: #71717a;">Price</th>
          <th style="text-align: right; padding: 6px 0; border-bottom: 1px solid #e4e4e7; font-size: 11px; text-transform: uppercase; color: #71717a;">Total</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

async function sendResendEmail(params: {
  to: string;
  subject: string;
  html: string;
  logTag: string;
}): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false, reason: "EMAIL_NOT_CONFIGURED" };
  }

  const to = params.to.trim();
  if (!to) {
    return { sent: false, reason: "MISSING_RECIPIENT" };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: getEmailFromAddress(),
        to: [to],
        subject: params.subject,
        html: params.html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.warn(`[${params.logTag}_FAILED]`, res.status, errText);
      return { sent: false, reason: "PROVIDER_ERROR" };
    }

    return { sent: true };
  } catch (error) {
    console.warn(`[${params.logTag}_ERROR]`, error);
    return { sent: false, reason: "NETWORK_ERROR" };
  }
}

/**
 * Sends a digital payment receipt via Resend REST API when RESEND_API_KEY is
 * configured. Never throws so payment recording always succeeds cleanly.
 */
export async function sendDigitalReceiptEmail(
  params: ReceiptEmailParams
): Promise<EmailSendResult> {
  const subtitle = `Receipt #${escapeHtml(params.receiptNumber)} &middot; Order ${escapeHtml(params.orderNumber)}${
    params.tableNumber ? ` &middot; Table ${escapeHtml(params.tableNumber)}` : ""
  }`;

  const bodyHtml = `
    ${params.items?.length ? renderItemsTable(params.items, params.currency) : ""}
    <div style="border-top: 1px solid #f4f4f5; border-bottom: 1px solid #f4f4f5; padding: 14px 0; font-size: 13px;">
      ${
        typeof params.subtotal === "number"
          ? `<div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span style="color: #52525b;">Subtotal</span>
              <strong>${escapeHtml(formatCurrency(params.subtotal, params.currency))}</strong>
            </div>`
          : ""
      }
      ${
        typeof params.taxAmount === "number" && params.taxAmount > 0
          ? `<div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span style="color: #52525b;">Tax</span>
              <strong>${escapeHtml(formatCurrency(params.taxAmount, params.currency))}</strong>
            </div>`
          : ""
      }
      <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
        <span style="color: #52525b;">Bill Payment </span>
        <strong>${escapeHtml(formatCurrency(params.amount, params.currency))}</strong>
      </div>
      ${
        params.tipAmount > 0
          ? `<div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span style="color: #52525b;">Tip</span>
              <strong>${escapeHtml(formatCurrency(params.tipAmount, params.currency))}</strong>
            </div>`
          : ""
      }
      <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
        <span style="color: #52525b;">Payment Method </span>
        <strong>${escapeHtml(params.method.replaceAll("_", " "))}</strong>
      </div>
      ${
        params.splitLabel
          ? `<div style="display: flex; justify-content: space-between;">
              <span style="color: #52525b;">Split Label</span>
              <strong>${escapeHtml(params.splitLabel)}</strong>
            </div>`
          : ""
      }
    </div>
    <div style="display: flex; justify-content: space-between; align-items: center; padding-top: 14px; font-size: 16px;">
      <span style="font-weight: 700;">Total Paid </span>
      <strong style="color: #059669;">${escapeHtml(formatCurrency(params.totalPaid, params.currency))}</strong>
    </div>
  `;

  return sendResendEmail({
    to: params.to,
    subject: `Receipt ${params.receiptNumber} — ${params.restaurantName}`,
    html: renderEmailShell({
      restaurantName: params.restaurantName,
      title: "Digital Payment Receipt",
      subtitle,
      bodyHtml,
    }),
    logTag: "EMAIL_RECEIPT",
  });
}

/**
 * Sends an itemized order confirmation email when RESEND_API_KEY is configured.
 * Never throws so order creation always succeeds cleanly.
 */
export async function sendOrderConfirmationEmail(
  params: OrderConfirmationEmailParams
): Promise<EmailSendResult> {
  const subtitle = `Order #${escapeHtml(params.orderNumber)} (ID: ${escapeHtml(
    params.orderId
  )}) &middot; ${escapeHtml(params.orderType.replaceAll("_", " "))}`;

  const bodyHtml = `
    <p style="margin: 0 0 14px; font-size: 13px; color: #3f3f46;">
      Hi <strong>${escapeHtml(params.customerName)}</strong>, we have received your order and our kitchen is on it.
    </p>
    ${
      params.deliveryAddress
        ? `<p style="margin: 0 0 14px; font-size: 12px; color: #52525b; background: #fafafa; padding: 10px 12px; border-radius: 10px;">
            <strong>Delivery Address:</strong> ${escapeHtml(params.deliveryAddress)}
          </p>`
        : ""
    }
    ${
      params.tableNumber
        ? `<p style="margin: 0 0 14px; font-size: 12px; color: #52525b;">
            <strong>Table:</strong> ${escapeHtml(params.tableNumber)}
          </p>`
        : ""
    }
    ${renderItemsTable(params.items, params.currency)}
    <div style="border-top: 1px solid #f4f4f5; padding-top: 12px; font-size: 13px;">
      <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
        <span style="color: #52525b;">Subtotal</span>
        <strong>${escapeHtml(formatCurrency(params.subtotal, params.currency))}</strong>
      </div>
      ${
        params.taxAmount > 0
          ? `<div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span style="color: #52525b;">Tax</span>
              <strong>${escapeHtml(formatCurrency(params.taxAmount, params.currency))}</strong>
            </div>`
          : ""
      }
      ${
        typeof params.deliveryFee === "number" && params.deliveryFee > 0
          ? `<div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span style="color: #52525b;">Delivery Fee</span>
              <strong>${escapeHtml(formatCurrency(params.deliveryFee, params.currency))}</strong>
            </div>`
          : ""
      }
      <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
        <span style="color: #52525b;">Payment Method</span>
        <strong>${escapeHtml(params.paymentMethod.replaceAll("_", " "))}</strong>
      </div>
      <div style="display: flex; justify-content: space-between; align-items: center; padding-top: 10px; border-top: 1px solid #e4e4e7; font-size: 16px;">
        <span style="font-weight: 700;">Total Amount</span>
        <strong style="color: #059669;">${escapeHtml(formatCurrency(params.totalAmount, params.currency))}</strong>
      </div>
    </div>
    ${
      params.trackingUrl
        ? `<div style="margin-top: 18px; text-align: center;">
            <a href="${escapeHtml(params.trackingUrl)}" style="display: inline-block; background: #18181b; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 600; padding: 10px 18px; border-radius: 10px;">
              Track Your Order
            </a>
          </div>`
        : ""
    }
  `;

  return sendResendEmail({
    to: params.to,
    subject: `Order Confirmed #${params.orderNumber} — ${params.restaurantName}`,
    html: renderEmailShell({
      restaurantName: params.restaurantName,
      title: "Order Confirmation",
      subtitle,
      bodyHtml,
    }),
    logTag: "EMAIL_ORDER_CONFIRMATION",
  });
}

/**
 * Sends a table reservation / waitlist confirmation email when RESEND_API_KEY
 * is configured. Never throws so booking creation always succeeds cleanly.
 */
export async function sendReservationConfirmationEmail(
  params: ReservationConfirmationEmailParams
): Promise<EmailSendResult> {
  const isWaitlist = params.type === "WAITLIST";
  const subtitle = `Booking Ref: ${escapeHtml(params.bookingId)} &middot; ${
    isWaitlist ? "Waitlist" : "Table Reservation"
  }`;

  const bodyHtml = `
    <p style="margin: 0 0 14px; font-size: 13px; color: #3f3f46;">
      Hi <strong>${escapeHtml(params.guestName)}</strong>, your ${
        isWaitlist ? "waitlist spot" : "table reservation"
      } at <strong>${escapeHtml(params.restaurantName)}</strong> is confirmed.
    </p>
    <div style="border-top: 1px solid #f4f4f5; border-bottom: 1px solid #f4f4f5; padding: 14px 0; font-size: 13px;">
      <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
        <span style="color: #52525b;">Party Size</span>
        <strong>${params.partySize} ${params.partySize === 1 ? "Guest" : "Guests"}</strong>
      </div>
      ${
        params.reservedFor
          ? `<div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span style="color: #52525b;">Date &amp; Time</span>
              <strong>${escapeHtml(new Date(params.reservedFor).toLocaleString())}</strong>
            </div>`
          : ""
      }
      ${
        params.tableNumber
          ? `<div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span style="color: #52525b;">Table</span>
              <strong>Table ${escapeHtml(params.tableNumber)}</strong>
            </div>`
          : ""
      }
      ${
        typeof params.queuePosition === "number"
          ? `<div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span style="color: #52525b;">Queue Position</span>
              <strong>#${params.queuePosition}</strong>
            </div>`
          : ""
      }
      ${
        params.notes
          ? `<div style="margin-top: 8px; color: #52525b;">
              <strong>Notes:</strong> ${escapeHtml(params.notes)}
            </div>`
          : ""
      }
    </div>
  `;

  return sendResendEmail({
    to: params.to,
    subject: `${isWaitlist ? "Waitlist Confirmed" : "Reservation Confirmed"} — ${params.restaurantName}`,
    html: renderEmailShell({
      restaurantName: params.restaurantName,
      title: isWaitlist ? "Waitlist Confirmation" : "Reservation Confirmation",
      subtitle,
      bodyHtml,
    }),
    logTag: "EMAIL_RESERVATION",
  });
}
