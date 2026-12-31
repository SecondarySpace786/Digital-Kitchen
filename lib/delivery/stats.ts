import { percent, sumMoney } from "@/lib/finance/money";
import { FAILURE_REASONS, type FailureReason, type Leg } from "./stages";

/** What analytics needs to know about one delivery. */
export interface DeliveryFact {
  createdAt: Date;
  leg: Leg;
  orderCancelled: boolean;
  zone: string | null;
  riderId: string | null;
  rider: string | null;
  km: number | null;
  food: number;
  fee: number;
  originalFee: number;
  riderPay: number;
  /** When work on it started: the kitchen time of a scheduled order, otherwise the order time. */
  startAt: Date;
  approvedAt: Date | null;
  readyAt: Date | null;
  assignedAt: Date | null;
  acceptedAt: Date | null;
  pickedUpAt: Date | null;
  departedAt: Date | null;
  deliveredAt: Date | null;
  promisedTo: Date | null;
  failureReason: string | null;
  redeliveries: number;
  complaints: number;
  rating: number | null;
}

const average = (values: number[], digits = 0) => (values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(digits)) : null);

/** Average minutes between two moments; negative gaps come from corrected records and are left out. */
function gap(facts: DeliveryFact[], from: (f: DeliveryFact) => Date | null, to: (f: DeliveryFact) => Date | null) {
  return average(facts.flatMap((f) => {
    const [a, b] = [from(f), to(f)];
    return a && b && b >= a ? [(b.getTime() - a.getTime()) / 60_000] : [];
  }));
}

export function summarizeDeliveries(facts: DeliveryFact[]) {
  const delivered = facts.filter((f) => f.leg === "DELIVERED");
  const earned = delivered.filter((f) => !f.orderCancelled);
  const failed = facts.filter((f) => ["FAILED", "RETURNING", "RETURNED"].includes(f.leg));
  const promised = delivered.filter((f) => f.promisedTo && f.deliveredAt);
  const rated = facts.flatMap((f) => (f.rating === null ? [] : [f.rating]));
  const fees = sumMoney(earned.map((f) => f.fee));
  const riderPay = sumMoney(facts.map((f) => f.riderPay));
  return {
    total: facts.length, delivered: delivered.length, failed: failed.length, cancelled: facts.filter((f) => f.leg === "CANCELLED").length,
    retried: facts.filter((f) => f.redeliveries > 0).length,
    foodSales: sumMoney(earned.map((f) => f.food)), fees, waivedFees: sumMoney(earned.map((f) => Math.max(0, f.originalFee - f.fee))), riderPay,
    /** Delivery charges less rider pay. Fuel, packaging and food cost are not part of it. */
    margin: sumMoney([fees, -riderPay]),
    onTime: percent(promised.filter((f) => f.deliveredAt! <= f.promisedTo!).length, promised.length), promised: promised.length,
    success: percent(delivered.length, delivered.length + failed.length),
    minutes: {
      total: gap(delivered, (f) => f.startAt, (f) => f.deliveredAt), prepare: gap(facts, (f) => f.approvedAt && (f.approvedAt > f.startAt ? f.approvedAt : f.startAt), (f) => f.readyAt),
      assign: gap(facts, (f) => f.approvedAt && (f.approvedAt > f.startAt ? f.approvedAt : f.startAt), (f) => f.assignedAt), pickup: gap(facts, (f) => f.acceptedAt, (f) => f.pickedUpAt),
      travel: gap(delivered, (f) => f.departedAt ?? f.pickedUpAt, (f) => f.deliveredAt),
    },
    km: average(delivered.flatMap((f) => (f.km === null ? [] : [f.km])), 1),
    complaints: facts.reduce((sum, f) => sum + f.complaints, 0), rating: average(rated, 1), ratings: rated.length,
  };
}
export type DeliverySummary = ReturnType<typeof summarizeDeliveries>;

const groupBy = <K extends string | number>(facts: DeliveryFact[], key: (f: DeliveryFact) => K | null) => {
  const groups = new Map<K, DeliveryFact[]>();
  for (const fact of facts) {
    const k = key(fact);
    if (k !== null) groups.set(k, [...(groups.get(k) ?? []), fact]);
  }
  return groups;
};

export function analyseDeliveries(facts: DeliveryFact[], days: string[], local: (at: Date) => { day: string; hour: number }) {
  const perDay = groupBy(facts, (f) => local(f.createdAt).day);
  const perHour = groupBy(facts, (f) => local(f.createdAt).hour);
  const rows = (groups: Map<string, DeliveryFact[]>) => [...groups].map(([name, list]) => ({ name, ...summarizeDeliveries(list) })).sort((a, b) => b.delivered - a.delivered || a.name.localeCompare(b.name));
  const names = new Map(facts.flatMap((f) => (f.riderId ? [[f.riderId, f.rider ?? "Rider"] as const] : [])));
  return {
    summary: summarizeDeliveries(facts),
    days: days.map((day) => {
      const s = summarizeDeliveries(perDay.get(day) ?? []);
      return { day, total: s.total, delivered: s.delivered, failed: s.failed, foodSales: s.foodSales, fees: s.fees };
    }),
    hours: Array.from({ length: 24 }, (_, hour) => ({ hour, total: perHour.get(hour)?.length ?? 0 })),
    zones: rows(groupBy(facts, (f) => f.zone ?? "No zone")),
    riders: rows(groupBy(facts, (f) => f.riderId)).map(({ name, ...r }) => ({ id: name, name: names.get(name)!, ...r })),
    failures: [...groupBy(facts, (f) => (f.failureReason as FailureReason | null))].map(([reason, list]) => ({ reason: FAILURE_REASONS[reason] ?? reason, count: list.length })).sort((a, b) => b.count - a.count),
  };
}
export type DeliveryAnalysis = ReturnType<typeof analyseDeliveries>;
