import { escapeHtml } from "@/lib/pos/receipt";
import { round } from "@/lib/inventory/units";
import { stepLabel, TRANSFER_STATUSES } from "./transfers";

/** The papers of a stock transfer. Each shows only what was known at that step. */
export const TRANSFER_PAPERS = { request: "Stock Request", dispatch: "Dispatch Note", receipt: "Goods Received Note", difference: "Discrepancy Report" } as const;
export type TransferPaper = keyof typeof TRANSFER_PAPERS;

interface Item { name: string; sku: string | null; unit: string; requested: number; approved: number; dispatched: number; received: number; damaged: number; missing: number; returned: number; unitCost: number; note: string | null }
export interface PaperTransfer {
  number: string; status: string; from: { name: string; code: string }; to: { name: string; code: string }; reason: string | null; notes: string | null; driver: string | null; vehicle: string | null;
  items: Item[]; events: { action: string; by: string | null; at: string; note: string | null }[]; createdAt: string;
}

const moved = (t: PaperTransfer) => t.items.some((i) => i.dispatched > 0);
const arrived = (t: PaperTransfer) => t.items.some((i) => i.received + i.damaged + i.missing > 0);
const differs = (i: Item) => i.damaged + i.missing + i.returned > 0;

export const papersOf = (t: PaperTransfer): TransferPaper[] => ["request", ...(moved(t) ? ["dispatch" as const] : []), ...(arrived(t) ? ["receipt" as const] : []), ...(t.items.some(differs) ? ["difference" as const] : [])];

interface Column { head: string; of: (i: Item) => string | number }
const COLUMNS: Record<TransferPaper, Column[]> = {
  request: [{ head: "Requested", of: (i) => i.requested }, { head: "Approved", of: (i) => i.approved }],
  dispatch: [{ head: "Approved", of: (i) => i.approved }, { head: "Sent", of: (i) => i.dispatched }, { head: "Checked", of: () => "" }],
  receipt: [{ head: "Sent", of: (i) => i.dispatched }, { head: "Received", of: (i) => i.received }, { head: "Damaged", of: (i) => i.damaged }, { head: "Missing", of: (i) => i.missing }],
  difference: [{ head: "Sent", of: (i) => i.dispatched }, { head: "Received", of: (i) => i.received }, { head: "Damaged", of: (i) => i.damaged }, { head: "Missing", of: (i) => i.missing }, { head: "Returned", of: (i) => i.returned }, { head: "Value of the difference", of: (i) => round((i.damaged + i.missing + i.returned) * i.unitCost).toFixed(2) }],
};
const SIGNATURES: Record<TransferPaper, string[]> = { request: ["Requested by", "Approved by"], dispatch: ["Packed by", "Driver"], receipt: ["Delivered by", "Received by"], difference: ["Sending branch", "Receiving branch"] };

const time = (value: string, timeZone: string) => new Date(value).toLocaleString("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function transferPaper(kind: TransferPaper, t: PaperTransfer, { organization, currency, timezone }: { organization: string; currency: string; timezone: string }) {
  const rows = kind === "difference" ? t.items.filter(differs) : kind === "request" ? t.items : t.items.filter((i) => i.dispatched > 0);
  const columns = COLUMNS[kind];
  const facts = [["From", `${t.from.name} (${t.from.code})`], ["To", `${t.to.name} (${t.to.code})`], ["Status", TRANSFER_STATUSES[t.status as keyof typeof TRANSFER_STATUSES]?.label ?? t.status], ["Asked on", time(t.createdAt, timezone)], ["Reason", t.reason], ["Driver", kind === "request" ? null : t.driver], ["Vehicle", kind === "request" ? null : t.vehicle], ["Notes", t.notes]].filter((f): f is [string, string] => !!f[1]);
  const e = escapeHtml;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${e(TRANSFER_PAPERS[kind])} ${e(t.number)}</title><style>
body{font:13px Arial,sans-serif;color:#18181b;margin:24px}h1{font-size:20px;margin:0}p{margin:2px 0 14px;color:#52525b}dl{display:grid;grid-template-columns:110px 1fr 110px 1fr;gap:4px 12px}dt{color:#52525b}dd{margin:0;font-weight:600}
table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border:1px solid #d4d4d8;padding:7px;text-align:left}th{background:#f4f4f5}td.n,th.n{text-align:right}.s{display:flex;gap:48px;margin-top:56px}.s div{flex:1;border-top:1px solid #18181b;padding-top:6px}@page{size:A4;margin:14mm}</style></head><body>
<h1>${e(TRANSFER_PAPERS[kind])}</h1><p>${e(organization)} · ${e(t.number)}${kind === "difference" ? ` · values in ${e(currency)}` : ""}</p>
<dl>${facts.map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v)}</dd>`).join("")}</dl>
<table><thead><tr><th>Item</th><th>Unit</th>${columns.map((c) => `<th class="n">${e(c.head)}</th>`).join("")}<th>Note</th></tr></thead><tbody>
${rows.map((i) => `<tr><td>${e(i.name)}${i.sku ? ` (${e(i.sku)})` : ""}</td><td>${e(i.unit)}</td>${columns.map((c) => `<td class="n">${e(String(c.of(i)))}</td>`).join("")}<td>${e(i.note ?? "")}</td></tr>`).join("")}</tbody></table>
<table><thead><tr><th>When</th><th>What</th><th>Who</th><th>Note</th></tr></thead><tbody>${t.events.map((v) => `<tr><td>${e(time(v.at, timezone))}</td><td>${e(stepLabel(v.action))}</td><td>${e(v.by ?? "")}</td><td>${e(v.note ?? "")}</td></tr>`).join("")}</tbody></table>
<div class="s">${SIGNATURES[kind].map((s) => `<div>${e(s)}</div>`).join("")}</div></body></html>`;
}
