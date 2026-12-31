import "server-only";
import type { z } from "zod";
import { toCsv, type Cell } from "@/lib/csv";
import { PAY_MODELS, type PayModel } from "@/lib/delivery/money";
import { ACCOUNT } from "@/lib/finance/accounts";
import { localDay } from "@/lib/finance/period";
import { createPdf, pdfResponse, type PdfBlock } from "@/lib/pdf";
import { prisma } from "@/lib/prisma";
import { formatCurrency } from "@/lib/utils";
import { getAnalytics } from "./analytics.service";
import { exportRows, getDelivery, type ListQuery, type periodQuery } from "./board.service";
import type { Viewer } from "./lifecycle.service";
import { getSettlement } from "./settlement.service";

const row = (label: string, value: string, bold = false): PdfBlock => ({ kind: "row", label, value, bold });
const heading = (text: string): PdfBlock => ({ kind: "heading", text });
const line: PdfBlock = { kind: "line" };

const clock = (timezone: string) => (at: string | Date | null) => (at ? new Intl.DateTimeFormat("en-GB", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date(at)) : "-");

export const csvResponse = (name: string, columns: string[], rows: Cell[][]) =>
  new Response(`\ufeff${toCsv(columns, rows)}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"`, "Cache-Control": "private, no-store" } });

export async function deliveriesCsv(restaurantId: string, input: ListQuery) {
  const { columns, rows } = await exportRows(restaurantId, input);
  return csvResponse(`deliveries-${new Date().toISOString().slice(0, 10)}`, columns, rows);
}

/** What travels with the food: who, where, what, and what to collect. */
export async function deliverySlip(viewer: Viewer, id: string) {
  const [d, venue] = await Promise.all([getDelivery(viewer, id), prisma.restaurant.findUniqueOrThrow({ where: { id: viewer.restaurantId }, select: { name: true, phone: true, timezone: true } })]);
  const money = (v: number) => formatCurrency(v, d.currency);
  const when = clock(venue.timezone);
  return pdfResponse(`delivery-${d.orderNumber}`, createPdf(`Delivery ${d.orderNumber}`, [
    { kind: "title", text: venue.name }, { kind: "text", text: `Delivery slip ${d.orderNumber} (${d.code})` }, { kind: "small", text: `Printed ${when(new Date())}` }, line,
    heading("Customer"), row("Name", d.customerName), row("Phone", d.customerPhone), row("Address", d.address), ...(d.landmark ? [row("Landmark", d.landmark)] : []), ...(d.instructions ? [row("Instructions", d.instructions)] : []), ...(d.zone ? [row("Zone", d.zone)] : []),
    row(d.scheduledFor ? "Scheduled for" : "Promised by", when(d.scheduledFor ?? d.promisedTo)), row("Rider", d.rider?.name ?? "Not assigned"), line,
    heading("Items"), ...d.lines.map((l) => row(`${l.quantity} x ${l.name}${l.options ? ` (${l.options})` : ""}${l.notes ? ` - ${l.notes}` : ""}`, money(l.unitPrice * l.quantity))), line,
    row("Food", money(d.bill.subtotal)), ...(d.bill.discount ? [row("Discount", `-${money(d.bill.discount)}`)] : []), ...(d.bill.tax ? [row("Tax", money(d.bill.tax))] : []), row("Delivery fee", money(d.bill.fee)), row("Total", money(d.bill.total), true),
    row("To collect", d.bill.due ? `${money(d.bill.due)} (${d.payment.toLowerCase().replaceAll("_", " ")})` : "Nothing, already paid", true), line,
    heading("Check before leaving"), ...d.checklist.items.map((text) => ({ kind: "text" as const, text: `[${d.checklist.done.includes(text) ? "x" : " "}] ${text}` })), line, { kind: "small", text: `Questions? Call ${venue.phone ?? venue.name}.` },
  ]));
}

const ACCOUNT_NAME: Record<string, string> = { [ACCOUNT.drawer]: "Cash drawer", [ACCOUNT.cash]: "Main cash", [ACCOUNT.bank]: "Bank" };

export async function settlementPdf(restaurantId: string, id: string, riderId?: string) {
  const { settlement: s, restaurant, entries } = await getSettlement(restaurantId, id, riderId);
  const money = (v: number) => formatCurrency(v, restaurant.currency);
  const when = clock(restaurant.timezone);
  return pdfResponse(s.number, createPdf(`Settlement ${s.number}`, [
    { kind: "title", text: restaurant.name }, { kind: "text", text: `Rider settlement and cash receipt ${s.number}` }, { kind: "small", text: `${when(s.createdAt)} - Status: ${s.status.toLowerCase()}` }, line,
    row("Rider", `${s.rider} (${s.riderCode})`), row("Period", `${s.periodFrom ? when(s.periodFrom) : "Start"} to ${when(s.periodTo)}`), row("Deliveries", String(s.deliveries)), line,
    heading("Cash"), row("Carried over", money(s.opening)), row("Collected from customers", money(s.collected)), row("Handed in before", `-${money(s.submitted)}`), ...(s.adjustments ? [row("Adjustments", money(s.adjustments))] : []), row("Cash due", money(s.cashDue), true),
    ...(s.kept ? [row("Kept by the rider as earnings", `-${money(s.kept)}`)] : []), row(`Received now (${ACCOUNT_NAME[s.account] ?? "Cash"})`, money(s.cashReceived), true), row("Still outstanding", money(s.outstanding), true), line,
    heading("Earnings"), row("Deliveries", money(s.earnings)), row("Tips", money(s.tips)), row("Bonuses", money(s.bonuses)), row("Deductions", `-${money(Math.abs(s.deductions))}`), row("Earnings due", money(s.earningsDue), true), row("Paid", money(s.earningsPaid), true),
    ...(entries.length ? [line, heading("Entries"), ...entries.map((e) => row(`${when(e.at)}  ${e.note ?? e.kind}`, money(e.amount)))] : []), line,
    ...(s.note ? [{ kind: "text" as const, text: `Note: ${s.note}` }] : []), ...(s.disputeNote ? [{ kind: "text" as const, text: `Dispute: ${s.disputeNote}` }] : []),
    row("Prepared by", s.createdBy ?? "-"), row("Approved by", s.approvedBy ?? "-"), { kind: "text", text: " " }, row("Rider's signature", "______________________"), row("Cashier's signature", "______________________"),
  ]));
}

export async function analyticsFile(restaurantId: string, input: z.infer<typeof periodQuery>, format: "csv" | "pdf") {
  const a = await getAnalytics(restaurantId, input);
  const name = `delivery-report-${localDay(new Date(), "UTC")}`;
  const money = (v: number) => formatCurrency(v, a.currency);
  const minutes = (v: number | null) => (v === null ? "-" : `${v} min`);
  const s = a.summary;
  if (format === "csv") {
    const columns = ["Group", "Name", "Deliveries", "Delivered", "Failed", "Cancelled", "On time %", "Average minutes", "Food sales", "Delivery charges", "Waived charges", "Rider pay", "Estimated margin", "Complaints", "Rating"];
    const cells = (group: string, label: string, r: typeof s): Cell[] => [group, label, r.total, r.delivered, r.failed, r.cancelled, r.promised ? r.onTime : null, r.minutes.total, r.foodSales, r.fees, r.waivedFees, r.riderPay, r.margin, r.complaints, r.rating];
    return csvResponse(name, columns, [cells("All", "All deliveries", s), ...a.zones.map((z) => cells("Zone", z.name, z)), ...a.riders.map((r) => cells("Rider", r.name, r)), ...a.days.map((d): Cell[] => ["Day", d.day, d.total, d.delivered, d.failed, null, null, null, d.foodSales, d.fees])]);
  }
  const part = (r: typeof s) => `${r.delivered} of ${r.total} delivered, ${r.promised ? `${r.onTime}% on time, ` : ""}${minutes(r.minutes.total)}, fees ${money(r.fees)}`;
  return pdfResponse(name, createPdf(`${a.restaurant} delivery report`, [
    { kind: "title", text: `${a.restaurant} - Delivery report` }, { kind: "small", text: `${a.period.from} to ${a.period.to}` }, line,
    heading("Deliveries"), row("Orders", String(s.total)), row("Delivered", String(s.delivered)), row("Failed", String(s.failed)), row("Cancelled", String(s.cancelled)), row("Delivered on time", s.promised ? `${s.onTime}% of ${s.promised}` : "-"),
    heading("Money"), row("Food sales", money(s.foodSales)), row("Delivery charges", money(s.fees)), row("Charges waived", money(s.waivedFees)), row("Rider pay", money(s.riderPay)), row("Delivery margin (estimated)", money(s.margin), true),
    { kind: "small", text: "Estimated: delivery charges less rider pay. Fuel, packaging and food cost are not included." },
    heading("Average times"), row("Kitchen", minutes(s.minutes.prepare)), row("Finding a rider", minutes(s.minutes.assign)), row("Rider to pickup", minutes(s.minutes.pickup)), row("On the road", minutes(s.minutes.travel)), row("Order to door", minutes(s.minutes.total), true),
    heading("Customers"), row("Complaints", String(s.complaints)), row("Average rating", s.rating === null ? "-" : `${s.rating} of 5 (${s.ratings})`),
    heading("Zones"), ...a.zones.map((z) => row(z.name, part(z))), heading("Riders"), ...a.riders.map((r) => row(r.name, part(r))),
    heading("Failed deliveries"), ...(a.failures.length ? a.failures.map((f) => row(f.reason, String(f.count))) : [{ kind: "text" as const, text: "None" }]),
  ]));
}

export const payLabel = (model: string) => PAY_MODELS[model as PayModel] ?? model;
