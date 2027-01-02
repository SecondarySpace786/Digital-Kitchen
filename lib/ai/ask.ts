import { z } from "zod";
import { PERIODS } from "@/lib/finance/period";
import { LANGUAGES } from "./language";
import { TOPIC_IDS, type TopicId } from "./topics";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const period = z.object({ key: z.enum(PERIODS), from: z.string().regex(DAY).optional(), to: z.string().regex(DAY).optional() })
  .refine((p) => p.key !== "custom" || (p.from && p.to && p.from <= p.to), "Choose a first and last day.");

export const METHODS = ["CASH", "CARD", "JAZZCASH", "EASYPAISA", "BANK_TRANSFER", "APPLE_PAY", "GOOGLE_PAY", "ONLINE"] as const;
export const SALES_CHANNELS = ["DINE_IN", "TAKEAWAY", "DELIVERY"] as const;
export const STAFF_ROLES = ["WAITER", "KITCHEN", "CASHIER", "MANAGER", "RIDER"] as const;

/** A question in a form the app can answer. It names a topic and a period, never figures, and carries no rights of its own. */
export const askSchema = z.object({
  topic: z.enum(TOPIC_IDS as [TopicId, ...TopicId[]]),
  language: z.enum(LANGUAGES),
  period: period.optional(),
  /** Compare with this period. */
  versus: period.optional(),
  /** The period talked about before this one, for "compare both". */
  prior: period.optional(),
  /** The figure the person asked about, when it is not the usual one of the topic. */
  focus: z.string().max(30).optional(),
  methods: z.array(z.enum(METHODS)).max(METHODS.length).optional(),
  channel: z.enum(SALES_CHANNELS).optional(),
  role: z.enum(STAFF_ROLES).optional(),
  rank: z.enum(["top", "bottom"]).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  view: z.enum(["chart", "table"]).optional(),
  /** Branches that were named. None means every branch the person may see. */
  branchIds: z.array(z.string().max(60)).max(100).optional(),
  tomorrow: z.boolean().optional(),
  late: z.boolean().optional(),
  /** A name or code to look up: a dish, a person, a table, an order. */
  subject: z.string().max(80).optional(),
});
export type Ask = z.infer<typeof askSchema>;
