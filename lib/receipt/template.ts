import type { PdfBlock } from "@/lib/pdf";
import { discountRows } from "@/lib/pos/receipt";
import { formatCurrency } from "@/lib/utils";

export interface ReceiptItem {
  name: string;
  details: string[];
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ReceiptModel {
  restaurant: {
    name: string;
    logoUrl: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    taxRegistrationNumber: string | null;
  };
  currency: string;
  receiptNumber: string;
  orderNumber: string;
  customerName: string | null;
  tableNumber: string | null;
  orderType: "DINE_IN" | "DELIVERY" | "TAKEAWAY";
  method: string;
  billType: string;
  status: string;
  paidAt: string;
  items: ReceiptItem[];
  subtotal: number;
  taxLabel: string;
  taxAmount: number;
  serviceCharge: number;
  deliveryFee: number;
  /** Each discount by name. They add up to `discountAmount`, or the list is empty. */
  discounts: { label: string; amount: number }[];
  discountAmount: number;
  orderTotal: number;
  billShare: number;
  tipAmount: number;
  totalPaid: number;
  reviewUrl: string | null;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const PREVIEW_TEXT =
  "Your payment has been confirmed. View your digital receipt and complete order details.";

const FONT = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const THANK_YOU: Record<ReceiptModel["orderType"], string> = {
  DINE_IN:
    "Thank you for dining with us! We appreciate your visit and look forward to serving you again.",
  DELIVERY:
    "Thank you for your order! We hope you enjoy your meal and look forward to delivering to you again.",
  TAKEAWAY:
    "Thank you for your order! We hope you enjoy your meal and look forward to serving you again.",
};

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const titleCase = (value: string) =>
  value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

export type Row = [label: string, value: string];

const isSplit = (model: ReceiptModel) => model.billShare < model.orderTotal - 0.01;

function detailRows(model: ReceiptModel): Row[] {
  const rows: Array<[string, string | null]> = [
    ["Receipt ID", model.receiptNumber],
    ["Order ID", model.orderNumber],
    ["Customer", model.customerName],
    ["Table", model.tableNumber],
    ["Order type", titleCase(model.orderType)],
    ["Payment method", titleCase(model.method)],
    ["Bill type", model.billType],
    ["Payment status", model.status],
  ];
  return rows.filter((row): row is Row => Boolean(row[1]));
}

function breakdownRows(model: ReceiptModel): Row[] {
  const money = (amount: number) => formatCurrency(amount, model.currency);
  const rows: Array<Row | false> = [
    ["Subtotal", money(model.subtotal)],
    ...discountRows({ discount: model.discountAmount, discounts: model.discounts }).map((d) => [d.label, `-${money(d.amount)}`] as [string, string]),
    model.taxAmount > 0 && [model.taxLabel, money(model.taxAmount)],
    model.serviceCharge > 0 && ["Service charge", money(model.serviceCharge)],
    model.deliveryFee > 0 && ["Delivery fee", money(model.deliveryFee)],
    ["Order total", money(model.orderTotal)],
    [isSplit(model) ? "Your share" : "Bill amount", money(model.billShare)],
    model.tipAmount > 0 && ["Tip", money(model.tipAmount)],
  ];
  return rows.filter((row): row is Row => Boolean(row));
}

function sectionTitle(title: string): string {
  return `<div class="muted" style="font:bold 11px/16px ${FONT};letter-spacing:1.5px;text-transform:uppercase;color:#74665a;padding-bottom:8px">${escapeHtml(title)}</div>`;
}

export function table(rows: string): string {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse">${rows}</table>`;
}

export function labelValueTable(rows: Row[]): string {
  return table(
    rows
      .map(
        ([label, value]) =>
          `<tr><td class="muted" valign="top" style="padding:6px 12px 6px 0;font:14px/21px ${FONT};color:#585450">${escapeHtml(label)}</td><td class="ink" align="right" valign="top" style="padding:6px 0;font:bold 14px/21px ${FONT};color:#25211e;word-break:break-word">${escapeHtml(value)}</td></tr>`
      )
      .join("")
  );
}

function itemsTable(model: ReceiptModel): string {
  const money = (amount: number) => formatCurrency(amount, model.currency);
  return table(
    model.items
      .map((item) => {
        const details = [...item.details, `${item.quantity} × ${money(item.unitPrice)}`]
          .map(escapeHtml)
          .join("<br>");
        return `<tr><td class="ink line" valign="top" style="padding:10px 12px 10px 0;border-bottom:1px solid #eee7de;font:bold 14px/21px ${FONT};color:#25211e">${escapeHtml(item.name)}<div class="muted" style="font:normal 12px/18px ${FONT};color:#74665a">${details}</div></td><td class="ink line" align="right" valign="top" style="padding:10px 0;border-bottom:1px solid #eee7de;font:bold 14px/21px ${FONT};color:#25211e;white-space:nowrap">${escapeHtml(money(item.lineTotal))}</td></tr>`;
      })
      .join("")
  );
}

function section(content: string): string {
  return `<tr><td class="pad" style="padding:20px 28px 0">${content}</td></tr>`;
}

const DIVIDER = `<tr><td class="pad" style="padding:16px 28px 0"><div class="line" style="border-top:1px dashed #d7cec4;font-size:0;line-height:0">&nbsp;</div></td></tr>`;

function header(model: ReceiptModel): string {
  const { name, logoUrl, address, phone, email } = model.restaurant;
  const logo = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" width="56" height="56" alt="${escapeHtml(name)}" style="display:block;margin:0 auto 10px;width:56px;height:56px;border-radius:12px;object-fit:cover;color:#ffcb76;font:12px ${FONT}">`
    : "";
  const contacts = [address, phone, email]
    .filter((value): value is string => Boolean(value))
    .map(escapeHtml)
    .join("<br>");

  return `<tr><td class="pad" align="center" bgcolor="#26221f" style="padding:24px 28px;background:#26221f;border-top:5px solid #f59e0b;border-radius:18px 18px 0 0">${logo}<div style="font:bold 13px/18px ${FONT};letter-spacing:1.5px;text-transform:uppercase;color:#ffcb76">${escapeHtml(name)}</div><h1 style="margin:8px 0 0;font:bold 23px/30px ${FONT};color:#ffffff">Digital Payment Receipt</h1>${contacts ? `<div style="padding-top:8px;font:12px/18px ${FONT};color:#d9d2ca">${contacts}</div>` : ""}</td></tr>`;
}

export function receiptPdfBlocks(model: ReceiptModel): PdfBlock[] {
  const money = (amount: number) => formatCurrency(amount, model.currency);
  const rows = (list: Row[]) => list.map(([label, value]) => ({ kind: "row" as const, label, value }));
  const { name, address, phone, email, taxRegistrationNumber } = model.restaurant;
  return [
    { kind: "title", text: name },
    ...[address, [phone, email].filter(Boolean).join(" | "), taxRegistrationNumber && `Tax registration: ${taxRegistrationNumber}`]
      .filter((line): line is string => !!line)
      .map((text) => ({ kind: "small" as const, text })),
    { kind: "line" },
    { kind: "heading", text: "Payment receipt" },
    ...rows([["Paid on", model.paidAt], ...detailRows(model)]),
    { kind: "line" },
    ...model.items.flatMap((item): PdfBlock[] => [
      { kind: "row", label: `${item.quantity} x ${item.name}`, value: money(item.lineTotal) },
      ...(item.details.length ? [{ kind: "small" as const, text: item.details.join(", ") }] : []),
    ]),
    { kind: "line" },
    ...rows(breakdownRows(model)),
    { kind: "row", label: "Total paid", value: money(model.totalPaid), bold: true },
    { kind: "line" },
    { kind: "small", text: THANK_YOU[model.orderType] },
  ];
}

export function renderReceiptEmail(model: ReceiptModel): RenderedEmail {
  const money = (amount: number) => formatCurrency(amount, model.currency);
  const totalPaid = money(model.totalPaid);
  const thankYou = THANK_YOU[model.orderType];
  const itemsTitle = isSplit(model) ? "Full table order" : "Your order";
  const { name, address, phone, taxRegistrationNumber } = model.restaurant;

  const footerLines = [
    name,
    address,
    phone,
    taxRegistrationNumber && `Tax registration: ${taxRegistrationNumber}`,
    "Powered by TableOS",
    "This is an automated receipt. Please keep it for your records.",
  ]
    .filter((line): line is string => Boolean(line))
    .map(escapeHtml)
    .join("<br>");

  const reviewButton = model.reviewUrl
    ? `<tr><td class="pad" align="center" style="padding:20px 28px 0"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" bgcolor="#b45309" style="border-radius:10px;background:#b45309"><a href="${escapeHtml(model.reviewUrl)}" style="display:inline-block;padding:13px 26px;font:bold 14px/18px ${FONT};color:#ffffff;text-decoration:none">Rate Your Experience</a></td></tr></table></td></tr>`
    : "";

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>Payment receipt ${escapeHtml(model.receiptNumber)}</title>
<style>
@media screen and (max-width:480px){.pad{padding-left:16px!important;padding-right:16px!important}.outer{padding:10px 6px!important}}
@media (prefers-color-scheme:dark){body,.outer{background:#171615!important}.paper{background:#262421!important}.ink{color:#fffaf4!important}.muted{color:#d9d2ca!important}.line{border-color:#534d47!important}.total{background:#163c32!important;border-color:#2f8f6b!important}.good{color:#a8f5d6!important}}
</style></head>
<body style="margin:0;padding:0;background:#f5f1eb">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#f5f1eb">${PREVIEW_TEXT}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse"><tr><td align="center" class="outer" bgcolor="#f5f1eb" style="padding:28px 12px;background:#f5f1eb">
<!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="paper" bgcolor="#fffefa" style="max-width:600px;background:#fffefa;border-radius:18px;text-align:left">
${header(model)}
<tr><td class="pad" align="center" style="padding:22px 28px 0"><div style="width:48px;height:48px;border-radius:24px;background:#059669;color:#ffffff;font:bold 24px/48px ${FONT};text-align:center">&#10003;</div><div class="ink" style="padding-top:10px;font:bold 19px/26px ${FONT};color:#25211e">Payment Successful</div><div class="good" style="font:bold 30px/40px ${FONT};color:#047857">${escapeHtml(totalPaid)}</div><div class="muted" style="font:13px/19px ${FONT};color:#74665a">${escapeHtml(model.paidAt)}<br>${escapeHtml(model.status)}</div></td></tr>
${DIVIDER}
${section(sectionTitle("Receipt details") + labelValueTable(detailRows(model)))}
${model.items.length ? DIVIDER + section(sectionTitle(itemsTitle) + itemsTable(model)) : ""}
${section(sectionTitle("Payment summary") + labelValueTable(breakdownRows(model)))}
<tr><td class="pad" style="padding:16px 28px 0"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td class="total" bgcolor="#e3f6ee" style="padding:16px;background:#e3f6ee;border:1px solid #6ee7b7;border-radius:12px">${table(`<tr><td class="good" style="font:bold 15px/22px ${FONT};color:#07583e;padding-right:8px">&#10003; Total Paid</td><td class="good" align="right" style="font:bold 22px/28px ${FONT};color:#07583e;white-space:nowrap">${escapeHtml(totalPaid)}</td></tr>`)}</td></tr></table></td></tr>
<tr><td class="pad ink" align="center" style="padding:24px 28px 0;font:15px/23px ${FONT};color:#25211e">${escapeHtml(thankYou)}</td></tr>
${reviewButton}
<tr><td class="pad muted" align="center" style="padding:22px 28px 26px;font:12px/19px ${FONT};color:#74665a">${footerLines}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;

  const lines = (rows: Row[]) => rows.map(([label, value]) => `${label}: ${value}`);
  const text = [
    `${name} — Digital Payment Receipt`,
    `Payment Successful: ${totalPaid}`,
    model.paidAt,
    "",
    ...lines(detailRows(model)),
    "",
    ...(model.items.length ? [`${itemsTitle}:`] : []),
    ...model.items.map((item) => {
      const details = item.details.length ? ` (${item.details.join("; ")})` : "";
      return `- ${item.quantity} x ${item.name}${details} @ ${money(item.unitPrice)} = ${money(item.lineTotal)}`;
    }),
    "",
    ...lines(breakdownRows(model)),
    `Total Paid: ${totalPaid}`,
    "",
    thankYou,
    ...(model.reviewUrl ? [`Rate your experience: ${model.reviewUrl}`] : []),
    "",
    [address, phone].filter(Boolean).join(" · "),
    "Powered by TableOS",
  ].join("\n");

  return {
    subject: `Payment Successful — ${totalPaid} | ${name}`.replace(/[\r\n]+/g, " "),
    html,
    text,
  };
}
