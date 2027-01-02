import { stationName } from "./tickets";
import { discountRows, methodLabel, type SlipData } from "@/lib/pos/receipt";
import { placeLabel } from "@/lib/order-place";
import { formatCurrency } from "@/lib/utils";
import type { BoardOrder, Station } from "./model";
import { labelOf } from "./rules";

/** Turns receipts and tickets into the byte commands that receipt printers understand. */

const ESC = 0x1b, GS = 0x1d;
const COLUMNS = { 58: 32, 80: 48 } as const;
export const OFFLINE_NOTICE = "OFFLINE RECEIPT - PENDING CLOUD SYNCHRONIZATION";

/** These printers know Latin letters only. Others are left out rather than printed as noise. */
export const printable = (text: string) => text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\u00a0|\u202f/g, " ").replace(/[^\x20-\x7e]/g, "");

export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of printable(text).split(/\s+/).filter(Boolean)) {
    for (let rest = word; rest; ) {
      if (line && line.length + 1 + rest.length <= width) { line += ` ${rest}`; rest = ""; }
      else if (!line && rest.length <= width) { line = rest; rest = ""; }
      else if (line) { lines.push(line); line = ""; }
      else { lines.push(rest.slice(0, width)); rest = rest.slice(width); }
    }
  }
  return line ? [...lines, line] : lines;
}

/** A label on the left and a value at the right edge, never overlapping. */
export function pair(left: string, right: string, width: number): string[] {
  const value = printable(right);
  const lines = wrap(left, Math.max(8, width - value.length - 1));
  const first = lines[0] ?? "";
  return [first + " ".repeat(Math.max(1, width - first.length - value.length)) + value, ...lines.slice(1)];
}

class Paper {
  private bytes: number[] = [ESC, 0x40];
  readonly width: number;
  constructor(mm: 58 | 80, private cut: boolean) { this.width = COLUMNS[mm]; }
  raw(...bytes: number[]) { this.bytes.push(...bytes); return this; }
  text(line: string) { for (const char of line) this.bytes.push(char.charCodeAt(0)); return this.raw(0x0a); }
  lines(text: string | null | undefined, width = this.width) { if (text) for (const line of wrap(text, width)) this.text(line); return this; }
  row(left: string, right: string) { for (const line of pair(left, right, this.width)) this.text(line); return this; }
  rule() { return this.text("-".repeat(this.width)); }
  center(on: boolean) { return this.raw(ESC, 0x61, on ? 1 : 0); }
  bold(on: boolean) { return this.raw(ESC, 0x45, on ? 1 : 0); }
  large(on: boolean) { return this.raw(GS, 0x21, on ? 0x11 : 0); }
  end() { this.raw(0x0a, 0x0a, 0x0a); if (this.cut) this.raw(GS, 0x56, 0x42, 0x00); return Uint8Array.from(this.bytes); }
}

export interface PaperOptions { width: 58 | 80; cut: boolean }

export function receiptBytes(slip: SlipData, options: PaperOptions, copy = false): Uint8Array {
  const paper = new Paper(options.width, options.cut);
  const money = (value: number) => formatCurrency(value, slip.currency);
  const amount = (label: string, value: number, sign = "") => { if (value) paper.row(label, sign + money(value)); };
  paper.center(true).bold(true).lines(slip.restaurant.name).bold(false).lines(slip.restaurant.address).lines(slip.restaurant.phone).lines(slip.restaurant.taxRegistrationNumber && `Tax reg: ${slip.restaurant.taxRegistrationNumber}`);
  if (copy) paper.bold(true).lines("*** DUPLICATE COPY ***").bold(false);
  if (slip.provisional) paper.bold(true).lines(OFFLINE_NOTICE).bold(false).lines("The final receipt follows once the sale is online.");
  paper.center(false).rule();
  if (slip.receiptNumber) paper.lines(`Receipt: ${slip.receiptNumber}`);
  paper.lines(slip.provisional ? `Reference: ${slip.provisional}` : `Order: ${slip.orderNumber}`);
  if (slip.provisional && slip.orderNumber !== slip.provisional) paper.lines(`For: ${slip.orderNumber}`);
  paper.lines(placeLabel(slip.orderType, slip.tableNumber)).lines(slip.date).lines(slip.cashier && `Cashier: ${slip.cashier}`).lines(slip.customer && `Customer: ${slip.customer}`).rule();
  for (const item of slip.items) {
    paper.row(`${item.quantity} x ${item.name}`, money(item.total));
    for (const detail of [item.options, item.notes]) if (detail) for (const line of wrap(detail, paper.width - 2)) paper.text(`  ${line}`);
  }
  if (slip.items.length) paper.rule();
  paper.row("Subtotal", money(slip.subtotal));
  for (const row of discountRows(slip)) paper.row(row.label, `-${money(row.amount)}`);
  amount(slip.restaurant.taxLabel, slip.tax);
  amount("Service charge", slip.serviceCharge);
  amount("Delivery", slip.deliveryFee);
  paper.bold(true).row("TOTAL", money(slip.total)).bold(false);
  amount("Tip", slip.tip);
  for (const p of slip.payments) paper.row(p.label ? `${methodLabel(p.method)} (${p.label})` : methodLabel(p.method), money(p.amount));
  amount("Cash received", slip.cashReceived ?? 0);
  amount("Change", slip.change ?? 0);
  if (slip.balance) paper.bold(true).row("BALANCE DUE", money(slip.balance)).bold(false);
  return paper.rule().center(true).lines(slip.restaurant.footer ?? "Thank you!").center(false).end();
}

export function ticketBytes(order: BoardOrder, station: Station | null, options: PaperOptions, { copy = false, others = [] as string[], time }: { copy?: boolean; others?: string[]; time: string }): Uint8Array {
  const paper = new Paper(options.width, options.cut);
  const half = Math.floor(paper.width / 2);
  paper.center(true).bold(true).lines(stationName(station)).large(true);
  for (const line of [placeLabel(order.orderType, order.tableNumber), labelOf(order)]) paper.lines(line, half);
  paper.large(false);
  if (copy) paper.lines("*** COPY - DO NOT COOK TWICE ***");
  paper.bold(false).center(false).lines(time).lines(order.takenBy && `Taken by: ${order.takenBy}`).rule();
  for (const item of order.items) {
    paper.bold(true).lines(`${item.quantity} x ${item.name}`).bold(false);
    for (const detail of [item.options, item.notes]) if (detail) for (const line of wrap(detail, paper.width - 3)) paper.text(`   ${line}`);
  }
  if (order.notes) paper.rule().bold(true).lines(order.notes).bold(false);
  if (others.length) paper.rule().lines(`Also cooking: ${others.join(", ")}`);
  return paper.end();
}

export function testBytes(name: string, options: PaperOptions, time: string): Uint8Array {
  const paper = new Paper(options.width, options.cut);
  return paper.center(true).bold(true).lines("TEST PRINT").bold(false).lines(name).lines(time).center(false).rule().text("1234567890".repeat(5).slice(0, paper.width)).row("Left", "Right").rule().lines("If the line above fits on one row, the paper width is right.").end();
}
