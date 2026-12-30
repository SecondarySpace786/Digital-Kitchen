import { toMinor } from "@/lib/finance/money";
import type { Channel, ProgramSettings } from "./program";

type Earn = ProgramSettings["earn"];

export interface EarnLine {
  menuItemId: string | null;
  categoryId: string | null;
  /** Price of the whole line, before any discount. */
  price: number;
  /** Who the line was for. A shared line is split evenly between these people. */
  owners: string[];
}

export interface EarnOrder {
  channel: Channel;
  subtotal: number;
  discount: number;
  tax: number;
  service: number;
  delivery: number;
  total: number;
  /** Money received and not returned. */
  paid: number;
  lines: EarnLine[];
}

/** The part of an order that may earn, in minor units and split between the people it was for. */
export function eligibleSpending(order: EarnOrder, earn: Earn): Map<string, number> {
  const shares = new Map<string, number>();
  const total = toMinor(order.total);
  const subtotal = toMinor(order.subtotal);
  if (!total || !subtotal || !earn.channels.includes(order.channel)) return shares;
  if (toMinor(order.subtotal) - toMinor(order.discount) < toMinor(earn.minOrder)) return shares;
  if (!earn.onDiscounted && order.discount > 0) return shares;

  const extras = (earn.onTax ? toMinor(order.tax) : 0) + (earn.onService ? toMinor(order.service) : 0) + (earn.onDelivery ? toMinor(order.delivery) : 0);
  const spendable = subtotal - toMinor(order.discount) + extras;
  const kept = Math.min(1, toMinor(order.paid) / total);
  for (const line of order.lines) {
    if (!lineEarns(line, earn) || !line.owners.length) continue;
    const share = (toMinor(line.price) / subtotal) * spendable * kept / line.owners.length;
    for (const owner of line.owners) shares.set(owner, (shares.get(owner) ?? 0) + share);
  }
  return shares;
}

/** What one customer spent on food, whatever the rules for earning are. */
export function spentBy(order: EarnOrder, customerId: string): number {
  const open: Earn = {
    mode: "SPEND", flatPoints: 0, spendPer: 1, pointsPer: 1, minOrder: 0, maxPerOrder: null, maxPerDay: null, maxBalance: null, channels: [order.channel],
    includeProducts: [], excludeProducts: [], excludeCategories: [], onTax: false, onService: false, onDelivery: false, onDiscounted: true, expiryDays: null, reviewPoints: 0,
  };
  return Math.round(eligibleSpending(order, open).get(customerId) ?? 0) / 100;
}

export function lineEarns(line: Pick<EarnLine, "menuItemId" | "categoryId">, earn: Earn) {
  if (earn.includeProducts.length && !earn.includeProducts.includes(line.menuItemId ?? "")) return false;
  return !earn.excludeProducts.includes(line.menuItemId ?? "") && !earn.excludeCategories.includes(line.categoryId ?? "");
}

/**
 * Whole points for one customer. An unfinished block of spending earns nothing, the
 * level's multiplier then applies to those points, and the result is rounded down.
 */
export function pointsFor(eligibleMinor: number, earn: Earn, multiplier = 1): number {
  // Rounding to a millionth first removes binary dust such as 29.999999999999996.
  const settle = (value: number) => Math.floor(Math.round(value * 1e6) / 1e6);
  const minor = Math.round(eligibleMinor * 1e4) / 1e4;
  const base = earn.mode === "FLAT" ? (minor > 0 ? earn.flatPoints : 0) : settle(minor / toMinor(earn.spendPer)) * earn.pointsPer;
  const points = settle(base * multiplier);
  return earn.maxPerOrder === null ? points : Math.min(points, earn.maxPerOrder);
}

/** Applies the daily and balance limits to newly earned points. */
export function withinLimits(points: number, earn: Earn, earnedToday: number, balance: number): number {
  const day = earn.maxPerDay === null ? Infinity : Math.max(0, earn.maxPerDay - earnedToday);
  const room = earn.maxBalance === null ? Infinity : Math.max(0, earn.maxBalance - balance);
  return Math.min(points, day, room);
}
