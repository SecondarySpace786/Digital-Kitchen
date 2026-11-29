import { z } from "zod";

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

export const guestOrderSchema = z.object({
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
  notes: z.string().trim().max(300).optional().or(z.literal("")),
  redeemReward: z.boolean().optional().default(false),
});

export const guestServiceRequestSchema = z.object({
  type: z.enum(["WAITER_CALL", "WATER", "BILL", "CUTLERY", "OTHER"]),
  message: z.string().trim().max(250).optional().or(z.literal("")),
});

export const guestReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  foodRating: z.coerce.number().int().min(1).max(5).optional(),
  serviceRating: z.coerce.number().int().min(1).max(5).optional(),
  ambienceRating: z.coerce.number().int().min(1).max(5).optional(),
  valueRating: z.coerce.number().int().min(1).max(5).optional(),
  tags: z.array(z.string().trim().max(40)).max(10).default([]),
  wouldRecommend: z.boolean().default(true),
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

export const guestLoyaltyQuerySchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").toLowerCase(),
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
export type GuestLoyaltyQueryInput = z.infer<typeof guestLoyaltyQuerySchema>;
export type GuestPaymentInput = z.infer<typeof guestPaymentSchema>;
