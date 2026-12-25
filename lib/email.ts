import {
  escapeHtml,
  labelValueTable,
  table,
  type RenderedEmail,
  type Row,
} from "@/lib/receipt/template";
import { safeTimeZone } from "@/lib/timezone";
import { formatCurrency } from "@/lib/utils";

export interface EmailOrderItem {
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice?: number;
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
  timeZone: string;
  tableNumber?: string | null;
  queuePosition?: number | null;
  notes?: string | null;
}

export interface EmailSendResult {
  sent: boolean;
  reason?: string;
  messageId?: string;
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

function getEmailFromAddress(displayName?: string): string {
  const configured =
    process.env.EMAIL_FROM?.trim() ||
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "TableOS <onboarding@resend.dev>";
  const name = displayName?.replace(/["<>,\r\n\\]/g, "").trim();
  if (!name) return configured;
  const address = configured.match(/<([^>]+)>/)?.[1] ?? configured;
  return `"${name}" <${address}>`;
}

const FONT = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function paragraph(html: string): string {
  return `<div style="padding-bottom:14px;font:14px/21px ${FONT};color:#25211e">${html}</div>`;
}

function renderEmailShell(params: {
  restaurantName: string;
  title: string;
  subtitle: string;
  bodyHtml: string;
}): string {
  const restaurantName = escapeHtml(params.restaurantName);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(params.title)}</title></head>
<body style="margin:0;padding:0;background:#f5f1eb">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse"><tr><td align="center" bgcolor="#f5f1eb" style="padding:24px 12px;background:#f5f1eb">
<!--[if mso]><table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#fffefa" style="max-width:560px;background:#fffefa;border-radius:16px;text-align:left"><tr><td style="padding:24px 20px">
<div style="font:bold 12px/18px ${FONT};letter-spacing:1.5px;text-transform:uppercase;color:#b45309">${restaurantName}</div>
<h1 style="margin:6px 0 0;font:bold 20px/28px ${FONT};color:#25211e">${escapeHtml(params.title)}</h1>
<div style="padding:4px 0 18px;font:13px/19px ${FONT};color:#74665a">${escapeHtml(params.subtitle)}</div>
${params.bodyHtml}
<div style="padding-top:22px;font:12px/19px ${FONT};color:#74665a;text-align:center">Thank you for choosing ${restaurantName}!</div>
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
}

function renderItemsTable(items: EmailOrderItem[], currency: string): string {
  if (!items.length) return "";
  const rows = items
    .map((item) => {
      const lineTotal = item.totalPrice ?? item.unitPrice * item.quantity;
      return `<tr><td valign="top" style="padding:8px 12px 8px 0;border-bottom:1px solid #eee7de;font:14px/21px ${FONT};color:#25211e;word-break:break-word"><strong>${item.quantity}&times;</strong> ${escapeHtml(item.name)}<div style="font:12px/18px ${FONT};color:#74665a">${escapeHtml(formatCurrency(item.unitPrice, currency))} each</div></td><td align="right" valign="top" style="padding:8px 0;border-bottom:1px solid #eee7de;font:bold 14px/21px ${FONT};color:#25211e;white-space:nowrap">${escapeHtml(formatCurrency(lineTotal, currency))}</td></tr>`;
    })
    .join("");
  return `<div style="padding-bottom:10px">${table(rows)}</div>`;
}

const textLines = (rows: Row[]) => rows.map(([label, value]) => `${label}: ${value}`);

const toSubject = (value: string) => value.replace(/[\r\n]+/g, " ");

export function renderOrderConfirmationEmail(
  params: OrderConfirmationEmailParams
): RenderedEmail {
  const money = (amount: number) => formatCurrency(amount, params.currency);
  const subtitle = `Order #${params.orderNumber} (ID: ${params.orderId}) · ${params.orderType.replaceAll("_", " ")}`;
  const intro = "we have received your order and our kitchen is on it.";

  const detailRows: Row[] = [];
  if (params.deliveryAddress) detailRows.push(["Delivery address", params.deliveryAddress]);
  if (params.tableNumber) detailRows.push(["Table", params.tableNumber]);

  const totalRows: Row[] = [["Subtotal", money(params.subtotal)]];
  if (params.taxAmount > 0) totalRows.push(["Tax", money(params.taxAmount)]);
  if (params.deliveryFee && params.deliveryFee > 0) {
    totalRows.push(["Delivery fee", money(params.deliveryFee)]);
  }
  totalRows.push(
    ["Payment method", params.paymentMethod.replaceAll("_", " ")],
    ["Total amount", money(params.totalAmount)]
  );

  const trackButton = params.trackingUrl
    ? `<table role="presentation" align="center" cellspacing="0" cellpadding="0" border="0" style="margin:18px auto 0"><tr><td align="center" bgcolor="#26221f" style="border-radius:10px;background:#26221f"><a href="${escapeHtml(params.trackingUrl)}" style="display:inline-block;padding:12px 22px;font:bold 14px/18px ${FONT};color:#ffffff;text-decoration:none">Track Your Order</a></td></tr></table>`
    : "";

  const bodyHtml = [
    paragraph(`Hi <strong>${escapeHtml(params.customerName)}</strong>, ${intro}`),
    detailRows.length ? labelValueTable(detailRows) : "",
    renderItemsTable(params.items, params.currency),
    labelValueTable(totalRows),
    trackButton,
  ].join("");

  const text = [
    `${params.restaurantName} — Order Confirmation`,
    subtitle,
    "",
    `Hi ${params.customerName}, ${intro}`,
    "",
    ...textLines(detailRows),
    ...params.items.map((item) => {
      const lineTotal = item.totalPrice ?? item.unitPrice * item.quantity;
      return `- ${item.quantity} x ${item.name} @ ${money(item.unitPrice)} = ${money(lineTotal)}`;
    }),
    "",
    ...textLines(totalRows),
    ...(params.trackingUrl ? ["", `Track your order: ${params.trackingUrl}`] : []),
    "",
    `Thank you for choosing ${params.restaurantName}!`,
  ].join("\n");

  return {
    subject: toSubject(`Order Confirmed #${params.orderNumber} — ${params.restaurantName}`),
    html: renderEmailShell({
      restaurantName: params.restaurantName,
      title: "Order Confirmation",
      subtitle,
      bodyHtml,
    }),
    text,
  };
}

export function renderReservationConfirmationEmail(
  params: ReservationConfirmationEmailParams
): RenderedEmail {
  const isWaitlist = params.type === "WAITLIST";
  const title = isWaitlist ? "Waitlist Confirmation" : "Reservation Confirmation";
  const subtitle = `Booking Ref: ${params.bookingId} · ${isWaitlist ? "Waitlist" : "Table Reservation"}`;
  const booking = isWaitlist ? "waitlist spot" : "table reservation";

  const rows: Row[] = [
    ["Party size", `${params.partySize} ${params.partySize === 1 ? "Guest" : "Guests"}`],
  ];
  if (params.reservedFor) {
    const reservedFor = new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: safeTimeZone(params.timeZone),
    }).format(new Date(params.reservedFor));
    rows.push(["Date & time", reservedFor]);
  }
  if (params.tableNumber) rows.push(["Table", `Table ${params.tableNumber}`]);
  if (typeof params.queuePosition === "number") {
    rows.push(["Queue position", `#${params.queuePosition}`]);
  }
  if (params.notes) rows.push(["Notes", params.notes]);

  const bodyHtml =
    paragraph(
      `Hi <strong>${escapeHtml(params.guestName)}</strong>, your ${booking} at <strong>${escapeHtml(params.restaurantName)}</strong> is confirmed.`
    ) + labelValueTable(rows);

  const text = [
    `${params.restaurantName} — ${title}`,
    subtitle,
    "",
    `Hi ${params.guestName}, your ${booking} at ${params.restaurantName} is confirmed.`,
    "",
    ...textLines(rows),
    "",
    `Thank you for choosing ${params.restaurantName}!`,
  ].join("\n");

  return {
    subject: toSubject(
      `${isWaitlist ? "Waitlist Confirmed" : "Reservation Confirmed"} — ${params.restaurantName}`
    ),
    html: renderEmailShell({
      restaurantName: params.restaurantName,
      title,
      subtitle,
      bodyHtml,
    }),
    text,
  };
}

function toFailureReason(status: number, message: string): string {
  if (status === 429) return "RATE_LIMITED";
  if (status === 403 && /testing emails|not verified/i.test(message)) {
    return "SENDER_NOT_VERIFIED";
  }
  if (status === 422 && /\bto\b|recipient/i.test(message)) return "INVALID_RECIPIENT";
  return "PROVIDER_ERROR";
}

const maskEmails = (value: string) => value.replace(/[^\s@()<>"']+@/g, "***@");

/** Never throws, so sending mail can never undo the action that triggered it. */
export async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  fromName?: string;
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
        from: getEmailFromAddress(params.fromName),
        to: [to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const body = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
    };
    if (!res.ok) {
      const message = body.message ?? "";
      console.warn(`[${params.logTag}_FAILED]`, res.status, maskEmails(message));
      return { sent: false, reason: toFailureReason(res.status, message) };
    }

    return { sent: true, messageId: body.id };
  } catch (error) {
    console.warn(
      `[${params.logTag}_ERROR]`,
      error instanceof Error ? error.message : "Unknown error"
    );
    return { sent: false, reason: "NETWORK_ERROR" };
  }
}

/**
 * Sends an itemized order confirmation email when RESEND_API_KEY is configured.
 * Never throws so order creation always succeeds cleanly.
 */
export async function sendOrderConfirmationEmail(
  params: OrderConfirmationEmailParams
): Promise<EmailSendResult> {
  return sendEmail({
    ...renderOrderConfirmationEmail(params),
    to: params.to,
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
  return sendEmail({
    ...renderReservationConfirmationEmail(params),
    to: params.to,
    logTag: "EMAIL_RESERVATION",
  });
}
