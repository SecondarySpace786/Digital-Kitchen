import type { Hours } from "./settings";
import { isOpenAt } from "./settings";
import type { Stage } from "./stages";

const MINUTE = 60_000;
const STEP = 5;
const down = (minutes: number) => Math.floor(minutes / STEP) * STEP;
const up = (minutes: number) => Math.ceil(minutes / STEP) * STEP;

export interface Window { from: Date; to: Date }

/** A range in steps of five minutes that grows with the uncertainty. Never a countdown. */
export function etaWindow(now: Date, minutes: number): Window {
  const spread = Math.max(5, minutes * 0.25);
  const from = Math.max(0, down(minutes - spread / 2));
  const to = Math.max(from + STEP, up(minutes + spread));
  return { from: new Date(now.getTime() + from * MINUTE), to: new Date(now.getTime() + to * MINUTE) };
}

export const travelMinutes = (km: number | null, speedKmh: number, fallback: number) => (km === null ? fallback : Math.max(3, Math.ceil((km / speedKmh) * 60)));

export interface EtaFacts {
  now: Date;
  stage: Stage;
  /** Minutes the kitchen needs for this order from the start. */
  prepMinutes: number;
  /** When cooking started, if it has. */
  startedAt: Date | null;
  /** Orders already waiting in the kitchen, for each cook to get through first. */
  kitchenQueue: number;
  travelMinutes: number;
  /** From the rider's present position to the restaurant, when known. */
  toPickupMinutes: number | null;
  /** Remaining minutes to the customer from the rider's present position, when known. */
  remainingMinutes: number | null;
  /** Other customers the rider will visit first. */
  stopsBefore: number;
  delayMinutes?: number;
}

const HANDOVER = 3;
const FIND_RIDER = 5;
const PER_STOP = 8;
const PER_QUEUED = 2;

const COOKING: Stage[] = ["RECEIVED", "AWAITING_APPROVAL", "CONFIRMED", "PREPARING"];

/** Minutes until the food should arrive, or null once it is no longer on its way. */
export function minutesLeft(f: EtaFacts, foodReady: boolean): number | null {
  if (["DELIVERED", "FAILED", "RETURNING", "RETURNED", "CANCELLED", "SCHEDULED"].includes(f.stage)) return null;
  const stops = f.stopsBefore * PER_STOP;
  const delay = f.delayMinutes ?? 0;
  if (f.stage === "ARRIVING") return Math.min(5, f.remainingMinutes ?? 5) + delay;
  if (f.stage === "OUT_FOR_DELIVERY" || f.stage === "PICKED_UP") return (f.remainingMinutes ?? f.travelMinutes) + stops + delay;

  const elapsed = f.startedAt ? (f.now.getTime() - f.startedAt.getTime()) / MINUTE : 0;
  const cooking = foodReady ? 0 : Math.max(3, f.prepMinutes + (f.startedAt ? 0 : Math.min(30, f.kitchenQueue * PER_QUEUED)) - elapsed);
  const rider = f.stage === "RIDER_ARRIVED" ? 0 : (f.toPickupMinutes ?? (COOKING.includes(f.stage) || f.stage === "READY" || f.stage === "AWAITING_RIDER" ? FIND_RIDER : 0));
  return Math.max(cooking, rider) + HANDOVER + f.travelMinutes + stops + delay;
}

export interface SchedulePlan { kitchenAt: Date; dispatchAt: Date }

/** Works backwards from the promised time: 20:00 with 20 minutes of travel and 30 of cooking starts at 19:10. */
export function planBackwards(arriveBy: Date, prepMinutes: number, travel: number): SchedulePlan {
  const dispatchAt = new Date(arriveBy.getTime() - travel * MINUTE);
  return { dispatchAt, kitchenAt: new Date(dispatchAt.getTime() - prepMinutes * MINUTE) };
}

export interface SlotRules {
  now: Date;
  leadMinutes: number;
  slotMinutes: number;
  perSlot: number;
  hours: Hours | null;
  /** The restaurant's own weekday and minute at an instant. */
  local: (at: Date) => { day: number; minute: number };
  taken: (start: Date) => number;
}

/** Slots inside one local day. `dayStart` is that day's midnight in the restaurant's time zone. */
export function slotsOfDay(dayStart: Date, dayEnd: Date, rules: SlotRules): { from: Date; to: Date; left: number }[] {
  const slots = [];
  const earliest = rules.now.getTime() + rules.leadMinutes * MINUTE;
  for (let t = dayStart.getTime(); t < dayEnd.getTime(); t += rules.slotMinutes * MINUTE) {
    const from = new Date(t);
    const to = new Date(t + rules.slotMinutes * MINUTE);
    if (t < earliest) continue;
    if (!isOpenAt(rules.hours, rules.local(from)) || !isOpenAt(rules.hours, rules.local(new Date(to.getTime() - MINUTE)))) continue;
    slots.push({ from, to, left: Math.max(0, rules.perSlot - rules.taken(from)) });
  }
  return slots;
}
