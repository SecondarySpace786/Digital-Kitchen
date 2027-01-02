import { z } from "zod";
import { REQUEST_KINDS } from "@/lib/cx/service-requests";
import { syncBody, type LocalSale } from "@/lib/offline/records";
import { offlineSaleSchema } from "@/lib/validations/offline";
import { DEVICE_ROLES, DEVICE_TYPES, type Board, type BoardOrder, type CloudLink, type HubDevice, type HubEvent, type SetupSnapshot, type Station, type StockLevel } from "./model";

/** What a device and a Hub say to each other over the local connection. */

const id = z.string().trim().min(1).max(64);
const text = (max: number) => z.string().trim().max(max);
/** Names one action of one person, so that sending it again after a lost answer changes nothing. */
const op = z.uuid();

export const pairSchema = z.object({
  /** An EC P-256 key. Its private half never leaves the browser that made it. */
  publicKey: z.object({ kty: z.literal("EC"), crv: z.literal("P-256"), x: text(64).min(1), y: text(64).min(1) }),
  name: text(40).min(2),
  type: z.enum(DEVICE_TYPES),
  code: text(12).default(""),
  pass: text(600).nullish(),
  appVersion: text(40).nullish(),
});

export const authSchema = z.object({ deviceId: id, signature: text(200), pass: text(600).nullish(), appVersion: text(40).nullish() });

const slipSchema = z.object({
  restaurant: z.object({ name: text(200), address: text(300).nullable(), phone: text(60).nullable(), taxRegistrationNumber: text(100).nullable(), footer: text(500).nullable(), taxLabel: text(40) }),
  currency: text(10), receiptNumber: text(60).nullable(), provisional: text(20).optional(), orderNumber: text(300), orderType: text(20), tableNumber: text(40).nullable(), cashier: text(100).nullable(), customer: text(100).nullable(), date: text(60),
  items: z.array(z.object({ name: text(200), options: text(500), notes: text(300).nullable(), quantity: z.number(), unitPrice: z.number(), total: z.number() })).max(200),
  subtotal: z.number(), discount: z.number(), discounts: z.array(z.object({ label: text(100), amount: z.number() })).max(50).optional(), tax: z.number(), serviceCharge: z.number(), deliveryFee: z.number(), total: z.number(), tip: z.number(),
  payments: z.array(z.object({ method: text(30), amount: z.number(), label: text(40).nullable() })).max(20), balance: z.number(), cashReceived: z.number().optional(), change: z.number().optional(),
});

/** The sale exactly as the cloud will get it, so both judge the same thing. */
const saleSchema = z.custom<LocalSale>((value) => {
  const sale = value as LocalSale | null;
  return !!sale && typeof sale === "object" && !!sale.sale && !!sale.slip && slipSchema.safeParse(sale.slip).success
    && offlineSaleSchema.safeParse(syncBody(sale, sale.sale.orderIds ?? [], new Date()).operation).success;
}, "This sale cannot be read.");

export const printerSchema = z.object({
  id: id.optional(),
  name: text(40).min(2),
  kind: z.enum(["NETWORK", "WINDOWS"]),
  /** An address in the restaurant's own network, or the printer's name in Windows. */
  target: text(120).min(1),
  port: z.number().int().min(1).max(65535).default(9100),
  width: z.union([z.literal(58), z.literal(80)]),
  receipts: z.boolean().default(false),
  /** Kitchen stations whose tickets it prints. "ALL" also covers dishes without a station. */
  stations: z.array(id).max(50).default([]),
  cut: z.boolean().default(true),
  enabled: z.boolean().default(true),
});
export type Printer = z.infer<typeof printerSchema> & { id: string };

export const requests = {
  ping: z.object({}),
  board: z.object({}),
  setup: z.object({}),
  sell: z.object({ sale: saleSchema, sentAt: z.iso.datetime(), tableVersion: z.number().int().nullish(), sameParty: z.boolean().default(false) }),
  "sale.status": z.object({ ids: z.array(id).max(500) }),
  "order.move": z.object({ op, orderId: id, status: z.enum(["APPROVED", "PREPARING", "READY", "SERVED", "COMPLETED", "CANCELLED"]), reason: text(200).optional(), /** When it happened, if a device repeats it later. */ at: z.iso.datetime().optional() }),
  /** Which of these steps are known here, and which of them the cloud has too. */
  "step.status": z.object({ ids: z.array(op).max(200) }),
  "order.received": z.object({ orderIds: z.array(id).max(200) }),
  "table.set": z.object({ op, tableId: id, status: z.enum(["AVAILABLE", "OCCUPIED", "RESERVED", "NEEDS_CLEANING"]), version: z.number().int().optional() }),
  "request.create": z.object({ op, tableId: id, kind: z.enum(REQUEST_KINDS as [string, ...string[]]), message: text(200).default("") }),
  "request.move": z.object({ op, requestId: id, stage: z.enum(["ACKNOWLEDGED", "ON_THE_WAY", "COMPLETED", "CANCELLED"]) }),
  print: z.object({ op, what: z.discriminatedUnion("kind", [z.object({ kind: z.literal("receipt"), saleId: id.nullish(), slip: slipSchema }), z.object({ kind: z.literal("ticket"), orderId: id })]), printerId: id.nullish(), again: z.boolean().default(false) }),
  nudge: z.object({}),
  status: z.object({}),
  devices: z.object({}),
  "device.update": z.object({ deviceId: id, name: text(40).min(2).optional(), type: z.enum(DEVICE_TYPES).optional(), role: z.enum(DEVICE_ROLES).optional(), userId: id.nullish(), stationIds: z.array(id).max(50).optional(), action: z.enum(["approve", "revoke", "disconnect", "save"]) }),
  "code.create": z.object({ type: z.enum(DEVICE_TYPES), role: z.enum(DEVICE_ROLES), userId: id.nullish(), stationIds: z.array(id).max(50).default([]) }),
  logs: z.object({ deviceId: id.nullish(), before: z.number().int().nullish() }),
  sync: z.object({}),
  printers: z.object({}),
  "printer.save": printerSchema,
  "printer.remove": z.object({ printerId: id }),
  "printer.test": z.object({ printerId: id }),
  "job.retry": z.object({ jobId: id }),
  backup: z.object({}),
} as const;

export type RequestType = keyof typeof requests;
export type RequestData<T extends RequestType> = z.input<(typeof requests)[T]>;

export interface DeviceSelf { device: HubDevice; person: { id: string; name: string; role: string } | null; supervisor: boolean }
export interface PrintJob { id: string; printerId: string; printer: string; title: string; kind: string; status: "QUEUED" | "SENDING" | "DONE" | "FAILED" | "UNCERTAIN"; attempts: number; message: string | null; createdAt: string; doneAt: string | null; byName: string; copyOf: string | null }
export interface LogRow { id: number; at: string; kind: string; message: string; deviceId: string | null }

export interface HubStatus {
  hubId: string; name: string; version: string; latest: string | null; startedAt: string; now: string; addresses: string[]; port: number; cloud: CloudLink;
  devices: { total: number; online: number; pending: number; kitchen: number };
  database: { ok: boolean; sizeBytes: number; freeBytes: number | null; checkedAt: string; message: string | null };
  backup: { lastAt: string | null; folder: string; protected: boolean; message: string | null };
  certificate: { fingerprint: string; expiresAt: string; authorityExpiresAt: string };
  memoryBytes: number;
}

/** A sale as the Hub knows it. */
export interface SaleState {
  id: string; status: "ACCEPTED" | "SYNCED" | "REVIEW" | "DISCARDED"; acceptedAt: string; orderIds: string[]; orderNumber: string | null; syncedAt: string | null; problem: { code: string; message: string } | null; warnings: string[];
}

export interface Replies {
  ping: { at: string };
  board: Board;
  setup: { setup: Pick<SetupSnapshot, "till" | "stations" | "zonesLayout" | "stationOf"> & { staff: { id: string; name: string; role: string }[] } | null; stock: StockLevel[]; stations: Station[] };
  sell: SaleState;
  "sale.status": SaleState[];
  "order.move": { order: BoardOrder };
  "step.status": { id: string; isOnline: boolean }[];
  "order.received": { ok: true };
  "table.set": { ok: true };
  "request.create": { requestId: string };
  "request.move": { ok: true };
  print: { jobs: PrintJob[] };
  nudge: { ok: true };
  status: HubStatus;
  devices: HubDevice[];
  "device.update": HubDevice;
  "code.create": { code: string; expiresAt: string };
  logs: LogRow[];
  sync: CloudLink;
  printers: { printers: Printer[]; jobs: PrintJob[]; windows: string[] };
  "printer.save": Printer;
  "printer.remove": { ok: true };
  "printer.test": PrintJob;
  "job.retry": PrintJob;
  backup: HubStatus["backup"];
}

export type Push =
  | { push: "hello"; protocol: number; hubId: string; name: string; version: string; nonce: string; addresses: string[] }
  | { push: "event"; event: HubEvent }
  | { push: "cloud"; cloud: CloudLink }
  | { push: "jobs"; jobs: PrintJob[] }
  | { push: "bye"; code: string; message: string };
export type Reply = { re: string; ok: true; data: unknown } | { re: string; ok: false; error: { code: string; message: string; details?: unknown } };

/** What a device signs to prove that it is the one that was paired. The Hub's id stops a fake Hub from using the answer elsewhere. */
export const challenge = (hubId: string, nonce: string) => new TextEncoder().encode(`tableos-hub:${hubId}:${nonce}`);
