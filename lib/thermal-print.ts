import type { LiveOrderRow } from "@/features/orders/LiveOrdersManager";
import { orderStatusLabel, placeLabel } from "@/lib/order-place";
import { formatCurrency } from "@/lib/utils";
import { formatRestaurantTimings, type RestaurantHoursInfo } from "@/lib/restaurant-hours";

export interface ThermalRestaurantMeta extends RestaurantHoursInfo {
  name: string;
  address?: string | null;
  phone?: string | null;
  currency?: string;
  taxLabel?: string | null;
  taxRegistrationNumber?: string | null;
  receiptFooterNote?: string | null;
  showWifiOnBill?: boolean;
  wifiSsid?: string | null;
  wifiPassword?: string | null;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function openThermalPrintWindow(title: string, bodyHtml: string) {
  if (typeof window === "undefined") return;
  const win = window.open("", "_blank", "width=380,height=680");
  if (!win) {
    window.alert("Please allow popups to print 80mm thermal receipts.");
    return;
  }

  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: 80mm auto;
      margin: 2mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      font-family: "Courier New", Courier, monospace;
      width: 74mm;
      margin: 0 auto;
      padding: 4px 2px 14px;
      color: #000;
      background: #fff;
      font-size: 12px;
      line-height: 1.35;
    }
    .center { text-align: center; }
    .right { text-align: right; }
    .bold { font-weight: 700; }
    .title { font-size: 15px; font-weight: 800; letter-spacing: 0.4px; }
    .subtitle { font-size: 11px; }
    .badge {
      display: inline-block;
      border: 1.5px solid #000;
      padding: 1px 6px;
      font-size: 11px;
      font-weight: 800;
      margin: 4px 0;
    }
    .divider {
      border-top: 1px dashed #000;
      margin: 6px 0;
    }
    .double-divider {
      border-top: 2px solid #000;
      margin: 6px 0;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 6px;
    }
    .item-row {
      margin: 4px 0;
    }
    .item-title {
      font-size: 13px;
      font-weight: 700;
    }
    .note {
      font-size: 11px;
      padding-left: 10px;
      font-style: italic;
    }
    .grand-total {
      font-size: 15px;
      font-weight: 800;
    }
    .footer {
      margin-top: 10px;
      font-size: 11px;
      text-align: center;
    }
    @media print {
      body { width: 100%; }
    }
  </style>
</head>
<body>
  ${bodyHtml}
  <script>
    window.onload = function () {
      window.focus();
      window.print();
    };
  </script>
</body>
</html>`);
  win.document.close();
}

/**
 * Prints an 80mm Kitchen Order Ticket (KOT) for kitchen stations.
 */
export function printThermalKot(order: LiveOrderRow, restaurantName = "TableOS Kitchen") {
  const created = new Date(order.createdAt).toLocaleString();
  const priorityBadge =
    order.priority && order.priority !== "NORMAL"
      ? `<div class="center"><span class="badge">PRIORITY: ${escapeHtml(order.priority)}</span></div>`
      : "";

  const itemsHtml = order.items
    .map((item) => {
      const stationTag = item.kitchenStation
        ? ` [${escapeHtml(item.kitchenStation.code)}]`
        : "";
      const noteHtml = item.notes
        ? `<div class="note">** ${escapeHtml(item.notes)}</div>`
        : "";
      return `
        <div class="item-row">
          <div class="item-title">${item.quantity}x ${escapeHtml(item.nameSnapshot)}${stationTag}</div>
          ${noteHtml}
        </div>
      `;
    })
    .join("");

  const orderNoteHtml = order.notes
    ? `<div class="divider"></div><div class="bold">ORDER NOTE:</div><div>${escapeHtml(order.notes)}</div>`
    : "";

  const html = `
    <div class="center title">KITCHEN ORDER TICKET</div>
    <div class="center subtitle">${escapeHtml(restaurantName)}</div>
    ${priorityBadge}
    <div class="double-divider"></div>
    <div class="row bold">
      <span>ORDER: ${escapeHtml(order.orderNumber)}</span>
      <span>${escapeHtml(placeLabel(order.orderType, order.table?.number).toUpperCase())}</span>
    </div>
    <div class="row subtitle">
      <span>${order.table ? `ZONE: ${escapeHtml(order.table.zone)}` : ""}</span>
      <span>${escapeHtml(created)}</span>
    </div>
    ${order.guestName ? `<div class="subtitle">GUEST: ${escapeHtml(order.guestName)}</div>` : ""}
    <div class="divider"></div>
    <div class="row bold subtitle">
      <span>QTY &amp; ITEM</span>
      <span>[STATION]</span>
    </div>
    <div class="divider"></div>
    ${itemsHtml}
    ${orderNoteHtml}
    <div class="double-divider"></div>
    <div class="footer bold">--- END OF KOT ---</div>
  `;

  openThermalPrintWindow(`KOT-${order.orderNumber}`, html);
}

/**
 * Prints an 80mm Customer Bill / Thermal Receipt.
 */
export function printThermalCustomerBill(
  order: LiveOrderRow,
  restaurant: ThermalRestaurantMeta
) {
  const currency = restaurant.currency ?? "USD";
  const created = new Date(order.createdAt).toLocaleString();
  const timings = formatRestaurantTimings(restaurant);
  const dueAmount = Math.max(0, order.totalAmount - order.paidTotal);

  const itemsHtml = order.items
    .map((item) => {
      const lineTotal = formatCurrency(item.unitPrice * item.quantity, currency);
      return `
        <div class="item-row">
          <div class="row">
            <span>${item.quantity}x ${escapeHtml(item.nameSnapshot)}</span>
            <span class="bold">${escapeHtml(lineTotal)}</span>
          </div>
          ${
            item.quantity > 1
              ? `<div class="subtitle" style="padding-left:10px;">@ ${escapeHtml(
                  formatCurrency(item.unitPrice, currency)
                )} each</div>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  const html = `
    <div class="center title">${escapeHtml(restaurant.name)}</div>
    ${restaurant.address ? `<div class="center subtitle">${escapeHtml(restaurant.address)}</div>` : ""}
    ${restaurant.phone ? `<div class="center subtitle">Tel: ${escapeHtml(restaurant.phone)}</div>` : ""}
    ${restaurant.taxRegistrationNumber ? `<div class="center subtitle">${escapeHtml(restaurant.taxRegistrationNumber)}</div>` : ""}
    ${timings ? `<div class="center subtitle">${escapeHtml(timings)}</div>` : ""}
    <div class="center"><span class="badge">CUSTOMER BILL</span></div>
    <div class="divider"></div>
    <div class="row">
      <span>Order: <span class="bold">${escapeHtml(order.orderNumber)}</span></span>
      <span class="bold">${escapeHtml(placeLabel(order.orderType, order.table?.number))}</span>
    </div>
    <div class="row subtitle">
      <span>Status: ${escapeHtml(orderStatusLabel(order.status, order.orderType, order.deliveryStatus))}</span>
      <span>${escapeHtml(created)}</span>
    </div>
    ${order.guestName ? `<div class="subtitle">Guest: ${escapeHtml(order.guestName)}</div>` : ""}
    <div class="divider"></div>
    <div class="row bold subtitle">
      <span>ITEM</span>
      <span>AMOUNT</span>
    </div>
    <div class="divider"></div>
    ${itemsHtml}
    <div class="divider"></div>
    <div class="row"><span>Subtotal</span><span>${escapeHtml(formatCurrency(order.subtotal, currency))}</span></div>
    ${
      order.taxAmount > 0
        ? `<div class="row"><span>${escapeHtml(
            restaurant.taxLabel?.trim() || "Tax"
          )}</span><span>${escapeHtml(formatCurrency(order.taxAmount, currency))}</span></div>`
        : ""
    }
    ${
      order.serviceCharge > 0
        ? `<div class="row"><span>Service Charge</span><span>${escapeHtml(
            formatCurrency(order.serviceCharge, currency)
          )}</span></div>`
        : ""
    }
    ${
      order.tipAmount > 0
        ? `<div class="row"><span>Tip</span><span>${escapeHtml(formatCurrency(order.tipAmount, currency))}</span></div>`
        : ""
    }
    <div class="double-divider"></div>
    <div class="row grand-total">
      <span>TOTAL</span>
      <span>${escapeHtml(formatCurrency(order.totalAmount, currency))}</span>
    </div>
    <div class="row">
      <span>Paid</span>
      <span>${escapeHtml(formatCurrency(order.paidTotal, currency))}</span>
    </div>
    <div class="row bold">
      <span>${dueAmount > 0 ? "Balance Due" : "Payment Status"}</span>
      <span>${dueAmount > 0 ? escapeHtml(formatCurrency(dueAmount, currency)) : "PAID IN FULL"}</span>
    </div>
    ${
      restaurant.showWifiOnBill !== false && restaurant.wifiSsid
        ? `<div class="divider"></div><div class="center subtitle">Wi-Fi: ${escapeHtml(
            restaurant.wifiSsid
          )}${
            restaurant.wifiPassword
              ? ` · Pass: ${escapeHtml(restaurant.wifiPassword)}`
              : ""
          }</div>`
        : ""
    }
    <div class="divider"></div>
    <div class="footer">
      <div>${escapeHtml(
        restaurant.receiptFooterNote?.trim() || "Thank you for dining with us!"
      )}</div>
      <div>Powered by TableOS</div>
    </div>
  `;

  openThermalPrintWindow(`BILL-${order.orderNumber}`, html);
}
