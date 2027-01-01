import { z } from "zod";
import { REQUEST_KINDS, type RequestKind } from "@/lib/cx/service-requests";
import { normalizePhone } from "@/lib/cx/recognition";
import { SPLIT_MODES } from "@/lib/cx/split-bill";

const requestId = z.string().trim().min(16).max(64);
const id = z.string().trim().min(1).max(60);
const guestPhone = z
  .string()
  .trim()
  .max(30)
  .refine((v) => !v || /^\+\d{10,15}$/.test(normalizePhone(v)), "Enter a valid phone number, such as 0300 1234567.")
  .optional();

export const guestOrderItemSchema = z
  .object({
    menuItemId: z.string().trim().min(1).optional(),
    comboDealId: z.string().trim().min(1).optional(),
    quantity: z.coerce.number().int().min(1).max(50),
    variantId: z.string().trim().min(1).optional(),
    modifierIds: z.array(z.string().trim().min(1)).default([]),
    notes: z.string().trim().max(250).optional().or(z.literal("")),
  })
  .refine((item) => Boolean(item.menuItemId || item.comboDealId), {
    message: "Each order item must reference a dish or combo deal.",
  });

export const benefitChoiceSchema = z.object({
  couponCode: z.string().trim().max(40).default(""),
  voucherIds: z.array(z.string().min(1).max(64)).max(10).default([]),
  points: z.number().int().min(0).max(10_000_000).default(0),
  /** The discount the customer was shown. The order is refused if it no longer holds. */
  expectedDiscount: z.number().min(0).optional(),
});

export const NO_BENEFITS = { couponCode: "", voucherIds: [] as string[], points: 0 };

export const guestOrderSchema = benefitChoiceSchema.extend({
  items: z
    .array(guestOrderItemSchema)
    .min(1, "Add at least one item to place an order."),
  guestName: z.string().trim().max(80).optional().or(z.literal("")),
  guestEmail: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .toLowerCase()
    .optional()
    .or(z.literal("")),
  guestPhone,
  requestId: requestId.optional(),
  /** Orders this browser sent before that were never answered. */
  unconfirmedIds: z.array(z.string().min(16).max(64)).max(5).default([]),
  notes: z.string().trim().max(300).optional().or(z.literal("")),
  redeemReward: z.boolean().optional().default(false),
});

export const guestServiceRequestSchema = z
  .object({
    kind: z.enum(REQUEST_KINDS as [RequestKind, ...RequestKind[]]).optional(),
    type: z.enum(["WAITER_CALL", "WATER", "BILL", "CUTLERY", "OTHER"]).optional(),
    message: z.string().trim().max(250).optional().or(z.literal("")),
  })
  .refine((request) => request.kind || request.type, "Choose what you need.");

export const guestReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  foodRating: z.coerce.number().int().min(1).max(5).optional(),
  serviceRating: z.coerce.number().int().min(1).max(5).optional(),
  ambienceRating: z.coerce.number().int().min(1).max(5).optional(),
  valueRating: z.coerce.number().int().min(1).max(5).optional(),
  tags: z.array(z.string().trim().max(40)).max(10).default([]),
  wouldRecommend: z.boolean().optional(),
  guestName: z.string().trim().max(80).optional().or(z.literal("")),
  guestEmail: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .toLowerCase()
    .optional()
    .or(z.literal("")),
  comment: z.string().trim().max(600).optional().or(z.literal("")),
  orderId: z.string().trim().min(1).optional(),
  requestId: requestId.optional(),
});

export const guestGameCreateSchema = z.object({
  gameType: z.enum(["TIC_TAC_TOE", "TRIVIA", "WORD_DUEL"]),
  mode: z.enum(["SAME_TABLE", "CROSS_TABLE"]).default("SAME_TABLE"),
});

export const guestGameActionSchema = z.object({
  action: z.enum(["JOIN", "MOVE", "FINISH"]),
  cellIndex: z.coerce.number().int().min(0).max(8).optional(),
  state: z.record(z.string(), z.unknown()).optional(),
  winnerLabel: z.string().trim().max(80).optional(),
});

const email = z.string().trim().email("Enter a valid email address.").toLowerCase();
const contact = z
  .object({ channel: z.enum(["EMAIL", "PHONE"]).default("EMAIL"), contact: z.string().trim().toLowerCase().max(200) })
  .refine((c) => (c.channel === "EMAIL" ? email.safeParse(c.contact).success : /^\+\d{10,15}$/.test(normalizePhone(c.contact))), "Enter a valid email address or phone number.");
export const verifyContactSchema = z.union([
  z.object({ action: z.literal("send") }).and(contact),
  z.object({ action: z.literal("confirm"), code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code."), remember: z.boolean().default(false) }).and(contact),
  z.object({ action: z.literal("forget"), everywhere: z.boolean().default(false) }),
]);

export const groupActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("join"), name: z.string().trim().min(1, "Enter your name.").max(40) }),
  z.object({ action: z.literal("leave") }),
  z.object({ action: z.literal("admit"), participantId: id }),
  z.object({ action: z.literal("remove"), participantId: id }),
  z.object({ action: z.literal("organizer"), participantId: id }),
  z.object({ action: z.literal("add"), item: guestOrderItemSchema, isShared: z.boolean().default(false), sharedWith: z.array(id).max(50).default([]) }),
  z.object({ action: z.literal("update"), itemId: id, quantity: z.number().int().min(0).max(50).optional(), notes: z.string().trim().max(250).optional(), isShared: z.boolean().optional(), sharedWith: z.array(id).max(50).optional() }),
  z.object({ action: z.literal("submit"), scope: z.enum(["MINE", "ALL"]), requestId, notes: z.string().trim().max(300).optional(), ...benefitChoiceSchema.shape }),
]);

export const splitQuoteSchema = z.object({
  mode: z.enum(SPLIT_MODES),
  participantId: id.nullish(),
  ways: z.number().int().min(2).max(50).optional(),
  itemIds: z.array(id).max(200).optional(),
  amount: z.number().positive().max(10_000_000).optional(),
});

export const splitPaymentSchema = splitQuoteSchema.extend({
  requestId,
  /** What the screen showed. A different server total is refused, so nobody pays a surprise amount. */
  expected: z.number().positive(),
  tipAmount: z.number().min(0).max(1_000_000).default(0),
  method: z.enum(["CASH", "BANK_TRANSFER", "CARD", "APPLE_PAY", "GOOGLE_PAY", "EASYPAISA", "JAZZCASH"]),
  payerEmail: email.optional().or(z.literal("")),
});

export const guestComplaintSchema = z.object({
  requestId: requestId.optional(),
  category: z.string().trim().min(1, "Choose a category.").max(80),
  description: z.string().trim().min(5, "Tell us what happened.").max(2000),
  orderId: id.optional(),
  orderItemId: id.optional(),
  name: z.string().trim().max(80).optional(),
  phone: guestPhone,
  email: email.optional().or(z.literal("")),
});

export const preferenceSchema = z.object({
  language: z.enum(["en", "roman", "ur"]).optional(),
  allergies: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  diets: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  favourites: z.array(id).max(200).optional(),
});

export const guestPaymentSchema = z.object({
  orderId: z.string().trim().min(1),
  amount: z.coerce.number().positive("Payment amount must be greater than zero."),
  tipAmount: z.coerce.number().min(0).default(0),
  method: z.enum([
    "CASH",
    "BANK_TRANSFER",
    "CARD",
    "APPLE_PAY",
    "GOOGLE_PAY",
    "EASYPAISA",
    "JAZZCASH",
  ]),
  splitLabel: z.string().trim().max(40).optional().or(z.literal("")),
  payerEmail: z
    .string()
    .trim()
    .email("Enter a valid email address.")
    .toLowerCase()
    .optional()
    .or(z.literal("")),
});

export type GuestOrderInput = z.infer<typeof guestOrderSchema>;
export type GuestServiceRequestInput = z.infer<typeof guestServiceRequestSchema>;
export type GuestReviewInput = z.infer<typeof guestReviewSchema>;
export type GuestGameCreateInput = z.infer<typeof guestGameCreateSchema>;
export type GuestGameActionInput = z.infer<typeof guestGameActionSchema>;
export type GroupAction = z.infer<typeof groupActionSchema>;
export type SplitPaymentInput = z.infer<typeof splitPaymentSchema>;
export type VerifyInput = z.infer<typeof verifyContactSchema>;
export type SplitQuoteInput = z.infer<typeof splitQuoteSchema>;
export type GuestComplaintInput = z.infer<typeof guestComplaintSchema>;
export type PreferenceInput = z.infer<typeof preferenceSchema>;
export type GuestPaymentInput = z.infer<typeof guestPaymentSchema>;
