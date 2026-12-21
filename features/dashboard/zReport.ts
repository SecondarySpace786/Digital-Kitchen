import { formatCurrency } from "@/lib/utils";
import type { DashboardOverviewData } from "@/types";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Printable 80mm-style closing report for the current day. */
export function buildZReportHtml(
  restaurant: DashboardOverviewData["restaurant"],
  zReport: DashboardOverviewData["analytics"]["zReport"],
  printedAt: Date = new Date()
) {
  const money = (value: number) => formatCurrency(value, restaurant.currency);
  const name = escapeHtml(restaurant.name);
  const methodRows = zReport.byMethod
    .map(
      (m) =>
        `<div class="row"><span>${escapeHtml(m.method.replaceAll("_", " "))} (${m.count})</span><strong>${money(m.total)}</strong></div>`
    )
    .join("");

  return `<!doctype html>
<html>
  <head>
    <title>Daily Z-Report — ${name}</title>
    <style>
      body { font-family: ui-monospace, monospace; padding:24px; color:#171c2a; max-width:340px; margin:0 auto; }
      h1 { margin:0; font-size:16px; text-align:center; }
      .sub { text-align:center; font-size:11px; color:#505869; margin:4px 0 14px; border-bottom:1px dashed #9198a8; padding-bottom:10px; }
      .row { display:flex; justify-content:space-between; font-size:12px; margin:6px 0; }
      .total { border-top:1px dashed #9198a8; margin-top:10px; padding-top:8px; font-size:14px; font-weight:700; }
      .sec { margin-top:14px; border-top:1px dashed #9198a8; padding-top:8px; font-size:11px; font-weight:700; text-transform:uppercase; }
    </style>
  </head>
  <body>
    <h1>${name}</h1>
    <div class="sub">DAILY CLOSING Z-REPORT<br />${printedAt.toLocaleDateString()}</div>
    <div class="row"><span>Orders Today</span><strong>${zReport.ordersToday}</strong></div>
    <div class="row"><span>Gross Sales</span><strong>${money(zReport.grossSales)}</strong></div>
    <div class="row"><span>Loyalty Discounts</span><strong>-${money(zReport.discountsToday)}</strong></div>
    <div class="row"><span>Tips Collected</span><strong>${money(zReport.tipsToday)}</strong></div>
    <div class="row total"><span>Net Collected</span><span>${money(zReport.netCollected)}</span></div>
    <div class="sec">Payment Breakdown</div>
    ${methodRows || `<div class="row"><span>No payments recorded today</span><span>-</span></div>`}
    <script>window.onload = () => { window.print(); }</script>
  </body>
</html>`;
}

/** Percentage change, or null when there is no baseline to compare against. */
export function percentChange(current: number, previous: number) {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export function greetingForHour(hour: number) {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function serviceLabelForHour(hour: number) {
  if (hour >= 5 && hour < 11) return "Breakfast service";
  if (hour >= 11 && hour < 16) return "Lunch service";
  if (hour >= 16 && hour < 23) return "Dinner service";
  return "After hours";
}
