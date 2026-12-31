import "server-only";
import { randomBytes } from "node:crypto";
import type { Delivery } from "@prisma/client";
import { z } from "zod";
import { quoteDelivery, type Quote } from "@/lib/delivery/pricing";
import { AppError, ConflictError } from "@/lib/errors";
import type { DeliveryRules } from "./config.service";
import { openJob, type Actor, type Address, type Tx } from "./job.service";
import type { Trip } from "./maps.service";
import { assertDeliverable, groundFor, localTime, planSchedule, quoteFor, takenSlots, type Ground, type Schedule } from "./quote.service";
import { deliveryReady } from "./ready";

export const pointInput = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });

/** Where and when an order goes. Prices are never read from the request. */
export const placeInput = z.object({
  area: z.string().trim().max(100).default(""),
  landmark: z.string().trim().max(160).default(""),
  point: pointInput.nullable().default(null),
  scheduledFor: z.iso.datetime().nullable().default(null),
});

/** Staff may set another fee, with a reason that stays on the delivery. */
export const feeChangeInput = z.object({ fee: z.coerce.number().min(0).max(50_000), reason: z.string().trim().min(3, "Say why the fee is different.").max(200) });

export interface DeliveryPlan {
  rules: DeliveryRules;
  quote: Quote;
  trip: Trip | null;
  schedule: Schedule | null;
  adjusted: { fee: number; reason: string; by: string } | null;
  fee: number;
  minutes: number;
  place: { point: { lat: number; lng: number } | null; area: string };
}

interface PlanRequest {
  place: z.infer<typeof placeInput>;
  subtotal: number;
  payment: string;
  staff?: { name: string; change?: z.infer<typeof feeChangeInput> | null };
}

/** A manager's own fee also settles where the order may go. Closed kitchens and minimums still count. */
const PLACE_PROBLEMS = new Set(["PIN_NEEDED", "OUTSIDE", "TOO_FAR"]);

/** For callers that price inside a transaction: read this first and pass it on. Null until the delivery tables exist. */
export const deliveryGround = async (restaurantId: string, point: { lat: number; lng: number } | null) => ((await deliveryReady()) ? groundFor(restaurantId, point) : null);

/** Everything about the delivery that is decided before the order is saved. Null until the delivery tables exist. */
export async function planDelivery(restaurantId: string, request: PlanRequest, options: { check?: boolean; ground?: Ground | null } = {}): Promise<DeliveryPlan | null> {
  if (options.ground === null || (!options.ground && !(await deliveryReady()))) return null;
  const { place, subtotal, payment, staff } = request;
  const scheduledFor = place.scheduledFor ? new Date(place.scheduledFor) : null;
  const { quote, trip, rules } = await quoteFor(restaurantId, { point: place.point, area: place.area, subtotal, payment, scheduledFor }, options.ground);
  const change = staff?.change ?? null;
  if (change) quote.problems = quote.problems.filter((p) => !PLACE_PROBLEMS.has(p.code));
  quote.ok = !quote.problems.length;
  if (options.check !== false) assertDeliverable(quote);
  return {
    rules, quote, trip,
    schedule: scheduledFor ? planSchedule(rules, scheduledFor, trip?.minutes ?? Math.max(5, rules.fallbackMinutes - rules.settings.prepMinutes)) : null,
    adjusted: change ? { ...change, by: staff!.name } : null,
    fee: change ? change.fee : quote.fee,
    minutes: quote.minutes?.max ?? (trip ? rules.settings.prepMinutes + trip.minutes : rules.fallbackMinutes),
    place: { point: place.point, area: place.area },
  };
}

/** Cash limits depend on the final amount, which is known only after offers and tax. */
export function assertPayment(plan: DeliveryPlan, payment: string, subtotal: number, total: number) {
  const { rules, quote, place, schedule } = plan;
  const again = quoteDelivery({ place, subtotal, payment, total, at: localTime(schedule?.from ?? new Date(), rules.timezone), distance: quote.distanceKm === null ? null : { km: quote.distanceKm, source: quote.distanceSource! } }, rules);
  const problem = again.problems.find((p) => p.code === "COD_LIMIT" || p.code === "PAYMENT");
  if (problem) throw new AppError(problem.message, 400, `DELIVERY_${problem.code}`);
}

/** Attaches the plan to the new order. One order at a time may take a place in a delivery slot. */
export async function attachPlan(tx: Tx, delivery: Pick<Delivery, "id" | "restaurantId" | "riderId">, plan: DeliveryPlan, details: { address: Address; charged: number }, actor: Actor) {
  if (plan.schedule) {
    const { from } = plan.schedule;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`slots:${delivery.restaurantId}`}))`;
    const taken = (await takenSlots(delivery.restaurantId, from, new Date(from.getTime() + 1), tx)).get(from.getTime()) ?? 0;
    if (taken >= plan.rules.settings.schedule.perSlot) throw new ConflictError("This delivery time was just taken. Please choose another one.");
  }
  await openJob(tx, delivery, { ...plan, point: plan.place.point, ...details }, actor);
}

export const newOrderCode = () => randomBytes(5).toString("hex").toUpperCase();
