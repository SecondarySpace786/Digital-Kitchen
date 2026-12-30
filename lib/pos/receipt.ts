import { sumMoney } from "@/lib/finance/money";
import { formatCurrency } from "@/lib/utils";

export interface SlipData {
  restaurant: {
    name: string;
    address: string | null;
    phone: string | null;
    taxRegistrationNumber: string | null;
    footer: string | null;
    taxLabel: string;
  };
  currency: string;
  receiptNumber: string | null;
  orderNumber: string;
  orderType: string;
  tableNumber: string | null;
  cashier: string | null;
  customer: string | null;
  date: string;
  items: { name: string; options: string; notes: string | null; quantity: number; unitPrice: number; total: number }[];
  subtotal: number;
  discount: number;
  discounts?: { label: string; amount: number }[];
  tax: number;
  serviceCharge: number;
  deliveryFee: number;
  total: number;
  tip: number;
  payments: { method: string; amount: number; label: string | null }[];
  balance: number;
  cashReceived?: number;
  change?: number;
}

export type PaperWidth = 58 | 80;

export const escapeHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export const methodLabel = (method: string) =>
  ({ CASH: "Cash", CARD: "Card", JAZZCASH: "JazzCash", EASYPAISA: "Easypaisa", BANK_TRANSFER: "Bank transfer" })[method] ??
  method.replaceAll("_", " ");

/** Every discount by name when the parts are known and add up, otherwise one line. */
export function discountRows(slip: Pick<SlipData, "discount" | "discounts">) {
  if (!slip.discount) return [];
  const parts = slip.discounts ?? [];
  return sumMoney(parts.map((d) => d.amount)) === slip.discount ? parts : [{ label: "Discount", amount: slip.discount }];
}

/** A self-contained page sized for a thermal roll. */
export function slipHtml(slip: SlipData, width: PaperWidth, duplicate = false): string {
  const money = (value: number) => escapeHtml(formatCurrency(value, slip.currency));
  const row = (label: string, value: string, strong = false) =>
    `<tr class="${strong ? "strong" : ""}"><td>${escapeHtml(label)}</td><td class="num">${value}</td></tr>`;
  const optional = (label: string, value: number, sign = "") => (value ? row(label, sign + money(value)) : "");
  const line = (text: string | null) => (text ? `<div>${escapeHtml(text)}</div>` : "");

  const items = slip.items
    .map(
      (item) => `<tr><td>${item.quantity} x ${escapeHtml(item.name)}
        ${item.options ? `<div class="sub">${escapeHtml(item.options)}</div>` : ""}
        ${item.notes ? `<div class="sub">${escapeHtml(item.notes)}</div>` : ""}
        ${item.quantity > 1 ? `<div class="sub">@ ${money(item.unitPrice)}</div>` : ""}</td>
        <td class="num">${money(item.total)}</td></tr>`,
    )
    .join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(slip.receiptNumber ?? slip.orderNumber)}</title>
<style>
  @page { size: ${width}mm auto; margin: 2mm; }
  body { width: ${width - 6}mm; margin: 0 auto; font: ${width === 58 ? 10 : 12}px/1.35 "Courier New", monospace; color: #000; background: #fff; }
  table { width: 100%; border-collapse: collapse; }
  td { vertical-align: top; padding: 1px 0; overflow-wrap: anywhere; }
  td.num { text-align: right; white-space: nowrap; padding-left: 4px; }
  hr { border: 0; border-top: 1px dashed #000; }
  .center { text-align: center; }
  .sub { padding-left: 8px; font-size: 0.9em; }
  .strong td, .strong { font-weight: 700; }
</style></head><body>
<div class="center"><div class="strong">${escapeHtml(slip.restaurant.name)}</div>
${line(slip.restaurant.address)}${line(slip.restaurant.phone)}
${line(slip.restaurant.taxRegistrationNumber && `Tax reg: ${slip.restaurant.taxRegistrationNumber}`)}
${duplicate ? '<div class="strong">*** DUPLICATE COPY ***</div>' : ""}</div><hr>
${line(slip.receiptNumber && `Receipt: ${slip.receiptNumber}`)}${line(`Order: ${slip.orderNumber}`)}
${line(slip.orderType.replaceAll("_", " ") + (slip.tableNumber ? ` - Table ${slip.tableNumber}` : ""))}
${line(slip.date)}${line(slip.cashier && `Cashier: ${slip.cashier}`)}${line(slip.customer && `Customer: ${slip.customer}`)}
<hr><table>${items}</table><hr>
<table>
${row("Subtotal", money(slip.subtotal))}
${discountRows(slip).map((d) => row(d.label, `-${money(d.amount)}`)).join("")}
${optional(slip.restaurant.taxLabel, slip.tax)}
${optional("Service charge", slip.serviceCharge)}
${optional("Delivery", slip.deliveryFee)}
${row("TOTAL", money(slip.total), true)}
${optional("Tip", slip.tip)}
${slip.payments.map((p) => row(p.label ? `${methodLabel(p.method)} (${p.label})` : methodLabel(p.method), money(p.amount))).join("")}
${slip.cashReceived ? row("Cash received", money(slip.cashReceived)) : ""}
${slip.change ? row("Change", money(slip.change), true) : ""}
${slip.balance ? row("BALANCE DUE", money(slip.balance), true) : ""}
</table><hr>
<div class="center">${escapeHtml(slip.restaurant.footer ?? "Thank you!")}</div>
</body></html>`;
}
