import { isPrivateName } from "./address";
import { z } from "zod";
import { REQUEST_KINDS } from "@/lib/cx/service-requests";
import { offlineSaleSchema } from "@/lib/validations/offline";
import type { SyncReply } from "@/lib/validations/offline";
import { DEVICE_ROLES, DEVICE_TYPES, type LiveSnapshot, type SetupSnapshot } from "./model";

/** What a Hub and the cloud say to each other. The Hub always asks; the cloud never has to reach into the restaurant. */

const text = (max: number) => z.string().trim().max(max);
const id = text(64).min(1);

export const addressesSchema = z.array(text(100).regex(/^[a-zA-Z0-9.:-]+$/)).max(12).transform((list) => list.filter(isPrivateName));

export const pairHubSchema = z.object({
  code: text(20).min(8), hubId: z.uuid(), token: text(100).min(43), instanceId: text(64).min(16), name: text(60).min(2), certificate: text(4000).startsWith("-----BEGIN CERTIFICATE-----"), version: text(20), addresses: addressesSchema, port: z.number().int().min(1).max(65535),
});

/** An order the Hub means: by the cloud's id, or by the sale that made it. */
const orderRef = z.union([z.object({ orderId: id }), z.object({ saleId: z.uuid() })]);

const by = z.object({ userId: id.nullable(), name: text(100), deviceId: id, role: z.enum(DEVICE_ROLES), stationIds: z.array(id).max(50) });

const base = { id: z.uuid(), at: z.iso.datetime(), by };
export const hubOperationSchema = z.discriminatedUnion("kind", [
  z.object({ ...base, kind: z.literal("sale"), dependsOn: z.uuid().nullable(), operation: offlineSaleSchema }),
  z.object({ ...base, kind: z.literal("order"), order: orderRef, status: z.enum(["APPROVED", "PREPARING", "READY", "SERVED", "COMPLETED", "CANCELLED"]), reason: text(200).optional() }),
  z.object({ ...base, kind: z.literal("table"), tableId: id, status: z.enum(["AVAILABLE", "OCCUPIED", "RESERVED", "NEEDS_CLEANING"]) }),
  z.object({ ...base, kind: z.literal("request"), tableId: id, requestKind: z.enum(REQUEST_KINDS as [string, ...string[]]), message: text(200) }),
  z.object({ ...base, kind: z.literal("request.move"), requestId: id, stage: z.enum(["ACKNOWLEDGED", "ON_THE_WAY", "COMPLETED", "CANCELLED"]) }),
]);
export type HubOperation = z.infer<typeof hubOperationSchema>;

export const healthSchema = z.object({
  startedAt: z.iso.datetime(), pending: z.number().int().min(0), review: z.number().int().min(0), cash: z.number().min(0), databaseOk: z.boolean(), databaseBytes: z.number().min(0), freeBytes: z.number().min(0).nullable(), lastBackupAt: z.iso.datetime().nullable(), devicesOnline: z.number().int().min(0), kitchensOnline: z.number().int().min(0), printers: z.number().int().min(0), printProblems: z.number().int().min(0),
  /** Nobody is at work, so the Hub calls less often. Its silence is then no outage. */
  resting: z.boolean(),
});
export type HubHealth = z.infer<typeof healthSchema>;

export const syncSchema = z.object({
  instanceId: text(64).min(16), version: text(20), name: text(60).min(2), addresses: addressesSchema, port: z.number().int().min(1).max(65535), certificate: text(4000), health: healthSchema, sentAt: z.iso.datetime(),
  /** Present when something changed, or from time to time. */
  devices: z.array(z.object({
    id, name: text(60), type: z.enum(DEVICE_TYPES), role: z.enum(DEVICE_ROLES), userId: id.nullable(), userName: text(100).nullable(), status: z.enum(["PENDING", "TRUSTED", "REVOKED"]), online: z.boolean(), appVersion: text(40).nullable(), registeredAt: z.iso.datetime(), lastSeenAt: z.iso.datetime().nullable(),
  })).max(200).optional(),
  operations: z.array(z.unknown()).max(50),
  /** Open orders the Hub shows, so that it hears when one was closed elsewhere. */
  known: z.array(id).max(1000),
  setupHash: text(64).nullable(),
});
export type SyncInput = z.infer<typeof syncSchema>;

export type OperationReply =
  | { id: string; kind: "sale"; reply: SyncReply }
  | { id: string; kind: "other"; status: "DONE" | "AHEAD" | "REVIEW" | "DISCARDED"; problem?: string; message?: string; requestId?: string }
  /** Something it depends on is not settled, or the server was busy: send it again later. */
  | { id: string; kind: "later"; code: string; message: string };

export interface SyncResult {
  now: string;
  replies: OperationReply[];
  live: LiveSnapshot;
  closed: { id: string; status: "COMPLETED" | "CANCELLED" }[];
  setup: { hash: string; data: SetupSnapshot } | null;
  revoked: string[];
  latestVersion: string | null;
}

export type Refused = "REPLACED" | "COPY" | "REFUSED";

/** A short-lived proof of who is signed in, which a Hub can check without the cloud. It carries no rights. */
export interface PassClaims { hub: string; user: string; until: number }
