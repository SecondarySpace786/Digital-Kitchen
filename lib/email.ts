import "server-only";
import { placeLabel } from "@/lib/order-place";
import { getEmailProvider } from "@/lib/mail";
import { holdForDemo } from "@/lib/demo/sandbox";
import type { EmailSendResult, OutgoingEmail } from "@/lib/mail/types";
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
  restaurantId: string;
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
  discountAmount?: number;
  taxAmount: number;
  deliveryFee?: number;
  totalAmount: number;
  trackingUrl?: string | null;
}

export interface ReservationConfirmationEmailParams {
  restaurantId: string;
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

export type { EmailSendResult };

export function isEmailConfigured(): boolean {
  return getEmailProvider()?.isConfigured() ?? false;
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
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(params.title)}</title></head>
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

const renderTrackButton = (trackingUrl?: string | null) =>
  trackingUrl
    ? `<table role="presentation" align="center" cellspacing="0" cellpadding="0" border="0" style="margin:18px auto 0"><tr><td align="center" bgcolor="#26221f" style="border-radius:10px;background:#26221f"><a href="${escapeHtml(trackingUrl)}" style="display:inline-block;padding:12px 22px;font:bold 14px/18px ${FONT};color:#ffffff;text-decoration:none">Track Your Order</a></td></tr></table>`
    : "";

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
  if (params.discountAmount) totalRows.push(["Discount", `-${money(params.discountAmount)}`]);
  if (params.taxAmount > 0) totalRows.push(["Tax", money(params.taxAmount)]);
  if (params.deliveryFee && params.deliveryFee > 0) {
    totalRows.push(["Delivery fee", money(params.deliveryFee)]);
  }
  totalRows.push(
    ["Payment method", params.paymentMethod.replaceAll("_", " ")],
    ["Total amount", money(params.totalAmount)]
  );

  const trackButton = renderTrackButton(params.trackingUrl);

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

/** A scheduled business report. The full report is attached; the message shows the main figures. */
export function renderReportEmail(params: { restaurantName: string; name: string; dates: string; sections: string[]; figures: Row[]; link: string }): RenderedEmail {
  const intro = `Your report is attached as a PDF. It contains: ${params.sections.join(", ")}.`;
  const outro = "You receive this because someone at your restaurant added you to this scheduled report. It can be changed under Custom Reports, Scheduled Reports.";
  return {
    subject: toSubject(`${params.name}, ${params.dates}: ${params.restaurantName}`),
    html: renderEmailShell({ restaurantName: params.restaurantName, title: params.name, subtitle: params.dates, bodyHtml: paragraph(escapeHtml(intro)) + (params.figures.length ? labelValueTable(params.figures) : "") + paragraph(escapeHtml(outro)) }),
    text: [`${params.restaurantName}: ${params.name}`, params.dates, "", intro, "", ...textLines(params.figures), "", ...(params.link.startsWith("http") ? [params.link, ""] : []), outro].join("\n"),
  };
}

/** The food left the restaurant, or it arrived. */
export function renderDeliveryEmail(params: { restaurantName: string; customerName: string; orderNumber: string; delivered: boolean; trackingUrl: string | null }): RenderedEmail {
  const title = params.delivered ? "Your order was delivered" : "Your order is on the way";
  const body = params.delivered ? "your order has been delivered. Enjoy your meal!" : "your order has left the restaurant. You can follow it on the tracking page.";
  const subtitle = `Order #${params.orderNumber}`;
  return {
    subject: toSubject(`${title} #${params.orderNumber} — ${params.restaurantName}`),
    html: renderEmailShell({
      restaurantName: params.restaurantName, title, subtitle,
      bodyHtml: paragraph(`Hi <strong>${escapeHtml(params.customerName)}</strong>, ${body}`) + renderTrackButton(params.trackingUrl),
    }),
    text: [`${params.restaurantName}: ${title}`, subtitle, "", `Hi ${params.customerName}, ${body}`, ...(params.trackingUrl ? ["", `Track your order: ${params.trackingUrl}`] : [])].join("\n"),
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
  if (params.tableNumber) rows.push(["Table", placeLabel("DINE_IN", params.tableNumber)]);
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

export interface MarketingEmailParams {
  restaurantName: string;
  logoUrl?: string | null;
  subject: string;
  body: string;
  imageUrl?: string | null;
  cta?: { label: string; url: string } | null;
  unsubscribeUrl: string;
}

const isUrdu = (text: string) => /[\u0600-\u06FF]/.test(text);

/** A promotion. Unlike a receipt it always carries a way to stop them. */
export function renderMarketingEmail(params: MarketingEmailParams): RenderedEmail {
  const rtl = isUrdu(params.body);
  const linkable = (url?: string | null) => (url && /^https?:\/\//i.test(url) ? escapeHtml(url) : null);
  const image = linkable(params.imageUrl);
  const cta = params.cta && linkable(params.cta.url);
  const paragraphs = params.body.split(/\n{2,}/).map((part) => `<p style="margin:0 0 14px">${escapeHtml(part).replace(/\n/g, "<br>")}</p>`).join("");
  const bodyHtml = [
    image ? `<img src="${image}" alt="" width="520" style="display:block;width:100%;max-width:520px;height:auto;border-radius:12px;margin:0 0 18px">` : "",
    `<div dir="${rtl ? "rtl" : "ltr"}" style="font:15px/24px ${FONT};color:#25211e;text-align:${rtl ? "right" : "left"}">${paragraphs}</div>`,
    cta ? `<table role="presentation" align="center" cellspacing="0" cellpadding="0" border="0" style="margin:10px auto 0"><tr><td align="center" bgcolor="#26221f" style="border-radius:10px;background:#26221f"><a href="${cta}" style="display:inline-block;padding:12px 22px;font:bold 14px/18px ${FONT};color:#ffffff;text-decoration:none">${escapeHtml(params.cta!.label)}</a></td></tr></table>` : "",
    `<div style="padding-top:22px;font:12px/19px ${FONT};color:#74665a;text-align:center">You get this because you agreed to offers from ${escapeHtml(params.restaurantName)}.<br><a href="${escapeHtml(params.unsubscribeUrl)}" style="color:#74665a;text-decoration:underline">Unsubscribe</a></div>`,
  ].join("");
  const text = [params.restaurantName, "", params.body, ...(params.cta ? ["", `${params.cta.label}: ${params.cta.url}`] : []), "", `You get this because you agreed to offers from ${params.restaurantName}.`, `Unsubscribe: ${params.unsubscribeUrl}`].join("\n");
  return { subject: toSubject(params.subject), html: renderEmailShell({ restaurantName: params.restaurantName, title: params.subject, subtitle: "", bodyHtml }), text };
}

/** Never throws, so sending mail can never undo the action that triggered it. */
export async function sendEmail(email: OutgoingEmail): Promise<EmailSendResult> {
  const held = await holdForDemo({
    restaurantId: email.restaurantId,
    channel: "EMAIL",
    recipient: email.to.trim(),
    subject: email.subject,
    body: email.text ?? email.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "),
  });
  // A captured message counts as sent, so the demo behaves like the real flow.
  if (held) return { sent: held === "captured", reason: "DEMO_SANDBOX" };

  const provider = getEmailProvider();
  if (!provider?.isConfigured()) {
    return { sent: false, reason: "EMAIL_NOT_CONFIGURED" };
  }

  const to = email.to.trim();
  if (!to) {
    return { sent: false, reason: "MISSING_RECIPIENT" };
  }

  return provider.send({ ...email, to });
}

/**
 * Sends an itemized order confirmation email when email is configured.
 * Never throws so order creation always succeeds cleanly.
 */
export async function sendOrderConfirmationEmail(
  params: OrderConfirmationEmailParams
): Promise<EmailSendResult> {
  return sendEmail({
    ...renderOrderConfirmationEmail(params),
    restaurantId: params.restaurantId,
    to: params.to,
    logTag: "EMAIL_ORDER_CONFIRMATION",
  });
}

/**
 * Sends a table reservation / waitlist confirmation email when email
 * is configured. Never throws so booking creation always succeeds cleanly.
 */
export async function sendReservationConfirmationEmail(
  params: ReservationConfirmationEmailParams
): Promise<EmailSendResult> {
  return sendEmail({
    ...renderReservationConfirmationEmail(params),
    restaurantId: params.restaurantId,
    to: params.to,
    logTag: "EMAIL_RESERVATION",
  });
}
