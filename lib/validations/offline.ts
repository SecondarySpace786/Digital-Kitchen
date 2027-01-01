import { z } from "zod";
import { submitSchema } from "@/lib/validations/pos";

const text = (max: number) => z.string().trim().max(max);
const money = z.number().finite().min(0).max(10_000_000);

const identity = {
  id: z.uuid(),
  restaurantId: text(64).min(1),
  takenById: text(64).min(1),
  takenByName: text(100),
  localReference: z.string().regex(/^LOCAL-[1-9][0-9]{5}$/),
  deviceId: text(64).min(1),
  takenAt: z.iso.datetime(),
  /** The device's own clock when it sent this, so a wrong clock can be corrected. */
  sentAt: z.iso.datetime(),
  total: money,
};

/** Only cash can be taken without a connection: nothing else can be checked on the device. */
export const offlineSaleSchema = z.object({
  ...identity,
  sale: submitSchema.refine((sale) => sale.tenders.every((t) => t.method === "CASH"), "Only cash can be recorded without a connection."),
  withOffers: z.boolean().default(false),
  /** The prices on the device's menu, kept so a supervisor can accept the sale as it was made. */
  sold: z.object({ lines: z.array(z.object({ name: text(200).min(1), unitPrice: money })).max(100), taxRate: z.number().min(0).max(100), serviceRate: z.number().min(0).max(100), deliveryFee: money }),
}).refine((o) => o.sold.lines.length === (o.sale.draft?.items.length ?? 0), "Every dish needs the price it was sold at.");

export const DECISIONS = ["AS_SOLD", "CURRENT"] as const;

export const offlineActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("sync"),
    operation: offlineSaleSchema,
    decision: z.object({
      prices: z.enum(DECISIONS),
      /** What happened to cash above what is really owed. */
      extra: z.enum(["RETURNED", "TIP"]).default("RETURNED"),
      reason: text(300).min(3, "Say why."),
    }).nullish(),
  }),
  z.object({ action: z.literal("discard"), operation: z.object({ ...identity, cash: money }), reason: text(300).min(3, "Say why this sale is removed.") }),
]);

export type OfflineSaleInput = z.infer<typeof offlineSaleSchema>;
export type OfflineAction = z.infer<typeof offlineActionSchema>;
export type OfflineDecision = NonNullable<Extract<OfflineAction, { action: "sync" }>["decision"]>;

export type SyncReply =
  | { status: "SYNCED"; orderIds: string[]; orderNumber: string | null; syncedAt: string }
  | { status: "DISCARDED"; by: string | null; reason: string | null }
  | { status: "REVIEW"; problem: string; message: string; facts: unknown };
