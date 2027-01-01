import { z } from "zod";

const id = z.string().min(1).max(64);
const money = z.number().finite().min(0).max(10_000_000);
const text = (max: number) => z.string().trim().max(max);

export const PAYMENT_METHODS = ["CASH", "CARD", "JAZZCASH", "EASYPAISA", "BANK_TRANSFER"] as const;

const itemSchema = z
  .object({
    menuItemId: id.nullish(),
    comboDealId: id.nullish(),
    variantId: id.nullish(),
    modifierIds: z.array(id).max(30).default([]),
    quantity: z.number().int().min(1).max(99),
    notes: text(250).nullish(),
  })
  .refine((item) => Boolean(item.menuItemId) !== Boolean(item.comboDealId), "Each line is one dish or one combo.");

export const draftSchema = z.object({
  orderType: z.enum(["DINE_IN", "TAKEAWAY", "DELIVERY"]),
  tableId: id.nullish(),
  customerId: id.nullish(),
  guestName: text(100).default(""),
  guestEmail: z.union([z.email(), z.literal("")]).default(""),
  deliveryPhone: text(40).default(""),
  deliveryAddress: text(250).default(""),
  deliveryArea: text(100).optional(),
  deliveryPoint: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).nullish(),
  deliveryFeeChange: z.object({ fee: money, reason: text(200).min(3, "Say why the fee is different.") }).nullish(),
  discount: z.object({ type: z.enum(["PERCENT", "FIXED"]), value: money, reason: text(120).default("") }).nullish(),
  redeemReward: z.boolean().default(false),
  couponCode: text(40).default(""),
  voucherIds: z.array(id).max(10).default([]),
  points: z.number().int().min(0).max(10_000_000).default(0),
  /** The cashier checked that this is the customer. A member card alone proves nothing. */
  identityChecked: z.boolean().default(false),
  expectedDiscount: money.optional(),
  notes: text(300).default(""),
  items: z.array(itemSchema).min(1, "The cart is empty.").max(100),
});

export const settingsSchema = z.object({
  maxDiscountPercent: z.number().min(0).max(100),
  requireDrawer: z.boolean(),
  receiptWidth: z.union([z.literal(58), z.literal(80)]),
  defaultOrderType: z.enum(["DINE_IN", "TAKEAWAY", "DELIVERY"]),
  showImages: z.boolean(),
  barcodes: z.record(z.string().trim().min(1).max(64), id).default({}),
});

export const submitSchema = z.object({
  action: z.literal("submit"),
  requestId: z.uuid(),
  draft: draftSchema.nullish(),
  orderIds: z.array(id).max(50).default([]),
  holdId: id.nullish(),
  handOver: z.boolean().default(false),
  tip: money.default(0),
  tenders: z
    .array(z.object({ method: z.enum(PAYMENT_METHODS), amount: money.positive(), label: text(40).nullish() }))
    .max(20)
    .default([]),
  cashReceived: money.default(0),
});

export const posActionSchema = z.discriminatedUnion("action", [
  submitSchema,
  z.object({ action: z.literal("hold"), holdId: id.nullish(), reference: text(80).default(""), total: money, draft: draftSchema }),
  z.object({ action: z.literal("discard_hold"), holdId: id }),
  z.object({ action: z.literal("approve_order"), orderId: id }),
  z.object({ action: z.literal("cancel_order"), orderId: id }),
  z.object({ action: z.literal("refund"), paymentId: id, reason: text(200).min(3, "Give a reason for the refund.") }),
  z.object({ action: z.literal("create_customer"), name: text(100).min(2), phone: text(40).min(5), email: z.union([z.email(), z.literal("")]).default("") }),
  z.object({ action: z.literal("quote"), draft: draftSchema }),
  z.object({ action: z.literal("claim_reward"), customerId: id, rewardId: id, requestId: z.uuid(), identityChecked: z.literal(true, "Check that this is the customer first.") }),
  z.object({ action: z.literal("save_settings"), settings: settingsSchema }),
]);

/** A cart that uses no coupon, reward or points. */
export const NO_REWARDS = { redeemReward: false, couponCode: "", voucherIds: [] as string[], points: 0, identityChecked: false };

export type PosAction = z.infer<typeof posActionSchema>;
export type PosDraft = z.infer<typeof draftSchema>;
export type SubmitInput = Extract<PosAction, { action: "submit" }>;
export type PosSettingsInput = z.infer<typeof settingsSchema>;
