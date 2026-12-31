import "server-only";
import { AppError } from "@/lib/errors";
import type { Point } from "@/lib/delivery/geo";
import { quoteDelivery, type Quote } from "@/lib/delivery/pricing";
import { planBackwards, slotsOfDay } from "@/lib/delivery/timing";
import { prisma } from "@/lib/prisma";
import { getZonedParts, startOfZonedDay } from "@/lib/timezone";
import { readRules, type DeliveryRules } from "./config.service";
import { measureTrip, type Trip } from "./maps.service";

export function localTime(at: Date, timezone: string) {
  const p = getZonedParts(at, timezone);
  return { day: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay(), minute: p.hour * 60 + p.minute };
}

export interface QuoteRequest {
  point: Point | null;
  area: string;
  subtotal: number;
  payment?: string | null;
  total?: number;
  /** When the customer wants it, or null for as soon as possible. */
  scheduledFor?: Date | null;
}

/** What a price depends on. Reading it may ask a map service, so it is done before a transaction opens. */
export interface Ground { rules: DeliveryRules; trip: Trip | null }
export interface PricedQuote extends Ground { quote: Quote }

export async function groundFor(restaurantId: string, point: Point | null): Promise<Ground> {
  const rules = await readRules(restaurantId);
  return { rules, trip: await measureTrip(rules.pickup, point, rules.settings) };
}

export async function quoteFor(restaurantId: string, request: QuoteRequest, ground?: Ground): Promise<PricedQuote> {
  const { rules, trip } = ground ?? (await groundFor(restaurantId, request.point));
  const quote = quoteDelivery({
    place: { point: request.point, area: request.area }, subtotal: request.subtotal, at: localTime(request.scheduledFor ?? new Date(), rules.timezone),
    distance: trip, payment: request.payment, total: request.total,
  }, rules);
  return { quote, trip, rules };
}

export function assertDeliverable(quote: Quote) {
  const [problem] = quote.problems;
  if (problem) throw new AppError(problem.message, 400, problem.code === "MIN_ORDER" ? "MIN_ORDER_NOT_MET" : `DELIVERY_${problem.code}`);
}

export async function takenSlots(restaurantId: string, from: Date, to: Date, db: Pick<typeof prisma, "deliveryJob"> = prisma) {
  const rows = await db.deliveryJob.groupBy({ by: ["scheduledFor"], where: { restaurantId, scheduledFor: { gte: from, lt: to }, leg: { not: "CANCELLED" } }, _count: true });
  return new Map(rows.map((r) => [r.scheduledFor!.getTime(), r._count]));
}

/** Days and times a customer can choose. */
export async function openSlots(restaurantId: string, rules: DeliveryRules, zoneHours: DeliveryRules["settings"]["hours"] = null, now = new Date()) {
  const { schedule, hours } = rules.settings;
  if (!schedule.enabled) return [];
  const first = startOfZonedDay(now, rules.timezone);
  const taken = await takenSlots(restaurantId, first, startOfZonedDay(now, rules.timezone, schedule.maxDays + 1));
  return Array.from({ length: schedule.maxDays + 1 }, (_, day) => {
    const from = startOfZonedDay(now, rules.timezone, day);
    const slots = slotsOfDay(from, startOfZonedDay(now, rules.timezone, day + 1), {
      now, leadMinutes: schedule.leadMinutes, slotMinutes: schedule.slotMinutes, perSlot: schedule.perSlot, hours: zoneHours ?? hours,
      local: (at) => localTime(at, rules.timezone), taken: (at) => taken.get(at.getTime()) ?? 0,
    });
    return { day: from.toISOString(), slots: slots.map((s) => ({ from: s.from.toISOString(), to: s.to.toISOString(), full: s.left === 0 })) };
  }).filter((d) => d.slots.length);
}

export interface Schedule { from: Date; to: Date; kitchenAt: Date; dispatchAt: Date }

/** Checks a chosen time again on the server and works out when the kitchen must start. */
export function planSchedule(rules: DeliveryRules, from: Date, travel: number, now = new Date()): Schedule {
  const { schedule } = rules.settings;
  const refuse = (message: string) => new AppError(message, 400, "SLOT_UNAVAILABLE");
  if (!schedule.enabled) throw refuse("Choosing a delivery time is not available.");
  if (from.getTime() < now.getTime() + schedule.leadMinutes * 60_000) throw refuse(`Choose a time at least ${schedule.leadMinutes} minutes from now.`);
  if (from >= startOfZonedDay(now, rules.timezone, schedule.maxDays + 1)) throw refuse(`You can order up to ${schedule.maxDays} days ahead.`);
  if (localTime(from, rules.timezone).minute % schedule.slotMinutes !== 0 || from.getTime() % 60_000 !== 0) throw refuse("Choose one of the times offered.");
  return { from, to: new Date(from.getTime() + schedule.slotMinutes * 60_000), ...planBackwards(from, rules.settings.prepMinutes, travel) };
}
