import { fromMinor, toMinor } from "@/lib/finance/money";
import type { Channel, ProgramSettings } from "./program";

export const BENEFIT_TYPES = {
  PERCENT: "Percentage discount",
  FIXED: "Fixed discount",
  FREE_DISH: "Free dish",
  FREE_DRINK: "Free drink",
  FREE_DESSERT: "Free dessert",
  FREE_UPGRADE: "Free upgrade",
  FREE_ADDON: "Free add-on",
  FREE_COMBO: "Exclusive combo",
  FREE_DELIVERY: "Free delivery",
  BUY_X_GET_Y: "Buy X get Y",
  CUSTOM: "Custom reward",
} as const;
export type BenefitType = keyof typeof BENEFIT_TYPES;

export const FREE_ITEM_TYPES: BenefitType[] = ["FREE_DISH", "FREE_DRINK", "FREE_DESSERT", "FREE_COMBO"];

/** What a benefit needs besides its type. Unused fields stay empty. */
export interface BenefitConfig {
  percent?: number;
  amount?: number;
  maxDiscount?: number;
  /** The free dish, or the dishes a discount is limited to. */
  menuItemId?: string;
  variantId?: string;
  comboDealId?: string;
  modifierId?: string;
  quantity?: number;
  productIds?: string[];
  categoryIds?: string[];
  buy?: number;
  get?: number;
  /** Dishes given free by BUY_X_GET_Y. Empty means the same dishes. */
  getProductIds?: string[];
  note?: string;
}

export interface BenefitLine {
  id: string;
  menuItemId: string | null;
  comboDealId: string | null;
  categoryId: string | null;
  variantId: string | null;
  modifierIds: string[];
  quantity: number;
  unitPrice: number;
  /** The parts of the price that an upgrade or add-on reward can take off. */
  variantPrice?: number;
  modifierPrices?: Record<string, number>;
}

export interface Clock {
  at: Date;
  /** 0 is Sunday, on the restaurant's own clock. */
  day: number;
  /** Minutes since midnight. */
  minute: number;
}

export interface TimeWindow { days: number[]; from: string; to: string }

export interface OfferRule {
  id: string;
  kind: "COUPON" | "HAPPY_HOUR";
  code: string | null;
  name: string;
  type: BenefitType;
  config: BenefitConfig;
  minOrder: number;
  firstOrderOnly: boolean;
  birthdayOnly: boolean;
  levelIds: string[];
  customerIds: string[];
  channels: string[];
  startsAt: Date | null;
  endsAt: Date | null;
  window: TimeWindow | null;
  usageLimit: number | null;
  perCustomer: number | null;
  isActive: boolean;
  used: number;
  usedByCustomer: number;
}

export interface VoucherRule {
  id: string;
  name: string;
  source: string;
  type: BenefitType;
  config: BenefitConfig;
  minOrder: number;
  channels: string[];
  expiresAt: Date | null;
}

export interface Shopper {
  id: string | null;
  levelId: string | null;
  levelName: string | null;
  levelPercent: number;
  /** Finished or running orders before this one. */
  priorOrders: number;
  isBirthday: boolean;
}

export const GUEST: Shopper = { id: null, levelId: null, levelName: null, levelPercent: 0, priorOrders: 0, isBirthday: false };

export type BenefitKind = "HAPPY_HOUR" | "LEVEL" | "COUPON" | "VOUCHER" | "POINTS" | "STAFF";

export interface AppliedBenefit {
  kind: BenefitKind;
  refId: string;
  label: string;
  amount: number;
  delivery: number;
}

const minuteOf = (time: string) => {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
};

/** A window that ends before it starts runs past midnight and belongs to the day it began. */
export function inWindow(window: TimeWindow | null, clock: Pick<Clock, "day" | "minute">): boolean {
  if (!window) return true;
  const [from, to] = [minuteOf(window.from), minuteOf(window.to)];
  const on = (day: number) => !window.days.length || window.days.includes(day);
  if (from < to) return on(clock.day) && clock.minute >= from && clock.minute < to;
  if (from === to) return on(clock.day);
  return (on(clock.day) && clock.minute >= from) || (on((clock.day + 6) % 7) && clock.minute < to);
}

export const NEEDS_CUSTOMER = "Confirm who you are to use this coupon.";
const COUPON_ENDED = "This coupon has expired.";

/** Why an offer cannot be used here, in words for the customer. Null means it can. */
export function offerProblem(offer: OfferRule, context: { channel: Channel; clock: Clock; shopper: Shopper; subtotal: number }): string | null {
  const { channel, clock, shopper, subtotal } = context;
  if (!offer.isActive) return "This coupon is not active.";
  if (offer.startsAt && clock.at < offer.startsAt) return "This coupon has not started yet.";
  if (offer.endsAt && clock.at >= offer.endsAt) return COUPON_ENDED;
  if (!inWindow(offer.window, clock)) return "This offer is not running at this time.";
  if (offer.channels.length && !offer.channels.includes(channel)) return "This coupon is not valid for this kind of order.";
  const personal = offer.customerIds.length || offer.levelIds.length || offer.firstOrderOnly || offer.birthdayOnly || offer.perCustomer !== null;
  if (personal && !shopper.id) return NEEDS_CUSTOMER;
  if (offer.customerIds.length && !offer.customerIds.includes(shopper.id!)) return "This coupon belongs to another customer.";
  if (offer.levelIds.length && !offer.levelIds.includes(shopper.levelId ?? "")) return "This coupon is for selected membership levels.";
  if (offer.firstOrderOnly && shopper.priorOrders > 0) return "This coupon is for a first order only.";
  if (offer.birthdayOnly && !shopper.isBirthday) return "This coupon is for your birthday.";
  if (offer.usageLimit !== null && offer.used >= offer.usageLimit) return "This coupon has been fully used.";
  if (offer.perCustomer !== null && offer.usedByCustomer >= offer.perCustomer) return "You have already used this coupon.";
  if (toMinor(subtotal) < toMinor(offer.minOrder)) return `This coupon needs an order of at least ${offer.minOrder}.`;
  return null;
}

export function voucherProblem(voucher: VoucherRule, context: { channel: Channel; at: Date; subtotal: number }): string | null {
  if (voucher.expiresAt && context.at >= voucher.expiresAt) return `"${voucher.name}" has expired.`;
  if (voucher.channels.length && !voucher.channels.includes(context.channel)) return `"${voucher.name}" is not valid for this kind of order.`;
  if (toMinor(context.subtotal) < toMinor(voucher.minOrder)) return `"${voucher.name}" needs an order of at least ${voucher.minOrder}.`;
  return null;
}

interface OpenLine extends BenefitLine {
  /** What is still unpaid by an earlier benefit, in minor units. */
  left: number;
  /** Units already given free. */
  freed: number;
}

const matches = (line: BenefitLine, products: string[] = [], categories: string[] = []) =>
  (!products.length && !categories.length) || products.includes(line.menuItemId ?? line.comboDealId ?? "") || categories.includes(line.categoryId ?? "");

/** Takes `off` from the lines in proportion to what each still costs, without losing a cent. */
function spread(lines: OpenLine[], off: number) {
  const total = lines.reduce((sum, l) => sum + l.left, 0);
  const take = Math.min(off, total);
  let given = 0;
  let seen = 0;
  for (const line of lines) {
    seen += line.left;
    const upTo = total ? Math.round((take * seen) / total) : 0;
    line.left -= upTo - given;
    given = upTo;
  }
  return given;
}

/** Gives away the cheapest matching dishes first, so the offer never costs more than it says. */
function freeUnits(lines: OpenLine[], count: number) {
  let taken = 0;
  let left = count;
  for (const line of [...lines].sort((a, b) => a.unitPrice - b.unitPrice)) {
    const units = Math.min(left, line.quantity - line.freed);
    if (units <= 0) continue;
    const off = Math.min(line.left, units * toMinor(line.unitPrice));
    line.left -= off;
    line.freed += units;
    taken += off;
    left -= units;
  }
  return { taken, short: left };
}

interface Applied { amount: number; delivery: number; problem?: string }

function apply(type: BenefitType, config: BenefitConfig, lines: OpenLine[], fee: number): Applied {
  const none = (problem: string): Applied => ({ amount: 0, delivery: 0, problem });
  const cap = config.maxDiscount ? toMinor(config.maxDiscount) : Infinity;
  const limited = lines.filter((l) => matches(l, config.productIds, config.categoryIds));
  if (type === "CUSTOM") return { amount: 0, delivery: 0 };
  if (type === "FREE_DELIVERY") return fee ? { amount: 0, delivery: Math.min(fee, cap) } : none("There is no delivery charge to waive.");
  if (type === "PERCENT" || type === "FIXED") {
    const base = limited.reduce((sum, l) => sum + l.left, 0);
    if (!base) return none("Nothing in the order qualifies.");
    return { amount: spread(limited, Math.min(cap, type === "FIXED" ? toMinor(config.amount) : Math.round((base * (config.percent ?? 0)) / 100))), delivery: 0 };
  }
  if (type === "BUY_X_GET_Y") {
    const [buy, get] = [Math.max(1, config.buy ?? 1), Math.max(1, config.get ?? 1)];
    const units = (rows: OpenLine[]) => rows.reduce((sum, l) => sum + l.quantity - l.freed, 0);
    const gifts = config.getProductIds?.length ? lines.filter((l) => matches(l, config.getProductIds)) : limited;
    const same = !config.getProductIds?.length;
    const free = same ? Math.floor(units(limited) / (buy + get)) * get : Math.min(units(gifts), Math.floor(units(limited) / buy) * get);
    if (!free) return none(`Add ${same ? buy + get : buy} qualifying dishes to use this.`);
    return { amount: freeUnits(gifts, free).taken, delivery: 0 };
  }
  if (type === "FREE_UPGRADE" || type === "FREE_ADDON") {
    const price = (l: OpenLine) => (type === "FREE_UPGRADE" ? (l.variantPrice ?? 0) : (l.modifierPrices?.[config.modifierId ?? ""] ?? Math.max(0, ...(config.modifierId ? [0] : Object.values(l.modifierPrices ?? {})))));
    const line = lines.filter((l) => matches(l, config.menuItemId ? [config.menuItemId] : config.productIds, config.categoryIds) && price(l) > 0).sort((a, b) => price(b) - price(a))[0];
    if (!line) return none(type === "FREE_UPGRADE" ? "Choose a larger size to use this." : "Choose the add-on to use this.");
    const off = Math.min(line.left, toMinor(price(line)));
    line.left -= off;
    return { amount: off, delivery: 0 };
  }
  const wanted = lines.filter((l) => (config.comboDealId ? l.comboDealId === config.comboDealId
    : config.menuItemId ? l.menuItemId === config.menuItemId && (!config.variantId || l.variantId === config.variantId)
    : matches(l, config.productIds, config.categoryIds)));
  const { taken, short } = freeUnits(wanted, config.quantity ?? 1);
  return short ? none("Add the free dish to the order to use this.") : { amount: Math.min(taken, cap), delivery: 0 };
}

export interface BenefitInput {
  lines: BenefitLine[];
  channel: Channel;
  clock: Clock;
  shopper: Shopper;
  happyHours: OfferRule[];
  coupon: OfferRule | null;
  vouchers: VoucherRule[];
  /** Points the customer wants to spend as money. */
  points: number;
  balance: number;
  deliveryFee: number;
  settings: Pick<ProgramSettings, "redeem" | "stacking">;
}

export interface BenefitResult {
  benefits: AppliedBenefit[];
  discount: number;
  deliveryFee: number;
  pointsUsed: number;
  /** Things the customer asked for that could not be applied. */
  problems: { kind: BenefitKind; refId: string; message: string }[];
}

/**
 * The only place a bill's discounts are worked out. The order is fixed:
 * happy hour, membership level, coupon, vouchers, then points used as money.
 * Each one applies to what is left after the one before it, and staff discounts,
 * tax and service charge follow outside.
 */
export function applyBenefits(input: BenefitInput): BenefitResult {
  const { stacking } = input.settings;
  const full = run(input, { happyHour: true, level: true });
  if (!input.coupon || !full.benefits.some((b) => b.kind === "COUPON")) return full;
  const clash = {
    happyHour: !stacking.couponWithHappyHour && full.benefits.some((b) => b.kind === "HAPPY_HOUR"),
    level: !stacking.couponWithLevel && full.benefits.some((b) => b.kind === "LEVEL"),
  };
  if (!clash.happyHour && !clash.level) return full;
  // Offers that may not be combined: the customer gets whichever saves more.
  const withCoupon = run(input, { happyHour: !clash.happyHour, level: !clash.level });
  const without = run({ ...input, coupon: null }, { happyHour: true, level: true });
  const saved = (r: BenefitResult) => toMinor(r.discount) - toMinor(r.deliveryFee);
  if (saved(withCoupon) >= saved(without)) return withCoupon;
  return { ...without, problems: [...without.problems, { kind: "COUPON", refId: input.coupon.id, message: "Your current offer already saves more than this coupon." }] };
}

function run(input: BenefitInput, use: { happyHour: boolean; level: boolean }): BenefitResult {
  const { channel, clock, shopper, settings } = input;
  const { redeem, stacking } = settings;
  const lines: OpenLine[] = input.lines.map((l) => ({ ...l, left: toMinor(l.unitPrice) * l.quantity, freed: 0 }));
  const subtotal = lines.reduce((sum, l) => sum + l.left, 0);
  const benefits: AppliedBenefit[] = [];
  const problems: BenefitResult["problems"] = [];
  let fee = toMinor(input.deliveryFee);
  let given = 0;
  let room = Math.floor((subtotal * stacking.maxPercent) / 100);

  const add = (kind: BenefitKind, refId: string, label: string, applied: Applied) => {
    if (applied.problem) return void problems.push({ kind, refId, message: applied.problem });
    fee -= applied.delivery;
    given += applied.amount;
    benefits.push({ kind, refId, label, amount: fromMinor(applied.amount), delivery: fromMinor(applied.delivery) });
  };
  /** Runs a benefit and puts back whatever goes over the owner's limit for one bill. */
  const limited = (type: BenefitType, config: BenefitConfig, rows = lines): Applied => {
    const before = lines.map((l) => ({ left: l.left, freed: l.freed }));
    const result = apply(type, config, rows, fee);
    if (!result.problem && result.amount <= room) { room -= result.amount; return result; }
    lines.forEach((l, i) => Object.assign(l, before[i]));
    if (result.problem) return result;
    const amount = spread(rows, room);
    room = 0;
    return amount ? { ...result, amount } : { amount: 0, delivery: 0, problem: "This bill already has the largest discount allowed." };
  };

  // Vouchers for a free dish are taken first, so no other offer is wasted on food that is free anyway.
  const usable = input.vouchers.filter((voucher) => {
    // Dishes being given away do not help an order reach a minimum.
    const problem = voucherProblem(voucher, { channel, at: clock.at, subtotal: fromMinor(subtotal - freeValue(input.vouchers, input.lines)) });
    if (problem) problems.push({ kind: "VOUCHER", refId: voucher.id, message: problem });
    return !problem;
  });
  const paidSubtotal = fromMinor(subtotal - freeValue(usable, input.lines));
  const isGift = (v: VoucherRule) => FREE_ITEM_TYPES.includes(v.type);
  // Something owed to a customer after a complaint is outside the promotion rules.
  const isOwed = (v: VoucherRule) => v.source === "RECOVERY";
  const voucherResult = (voucher: VoucherRule) => add("VOUCHER", voucher.id, voucher.name, isOwed(voucher) ? apply(voucher.type, voucher.config, lines, fee) : limited(voucher.type, voucher.config));
  usable.filter(isGift).forEach(voucherResult);

  if (use.happyHour) {
    const running = input.happyHours.filter((o) => !offerProblem(o, { channel, clock, shopper, subtotal: paidSubtotal }));
    // Overlapping offers never add up: each dish takes the best one.
    const best = new Map<string, OpenLine[]>();
    for (const line of lines) {
      if (!line.left) continue;
      const worth = (o: OfferRule) => (matches(line, o.config.productIds, o.config.categoryIds) ? (o.type === "PERCENT" ? (line.left * (o.config.percent ?? 0)) / 100 : toMinor(o.config.amount)) : 0);
      const top = running.map((o) => [o, worth(o)] as const).filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (top) best.set(top.id, [...(best.get(top.id) ?? []), line]);
    }
    for (const offer of running) {
      const rows = best.get(offer.id);
      if (rows) add("HAPPY_HOUR", offer.id, offer.name, limited(offer.type, offer.config, rows));
    }
  }

  if (use.level && shopper.levelPercent > 0) {
    const applied = limited("PERCENT", { percent: shopper.levelPercent });
    if (!applied.problem) add("LEVEL", shopper.levelId ?? "", `${shopper.levelName} member discount`, applied);
  }

  const hasPromoVoucher = usable.some((v) => !isOwed(v));
  if (input.coupon) {
    const { coupon } = input;
    const problem = offerProblem(coupon, { channel, clock, shopper, subtotal: paidSubtotal })
      ?? (hasPromoVoucher && !stacking.couponWithVoucher ? "A coupon cannot be used together with a reward." : null);
    add("COUPON", coupon.id, `Coupon ${coupon.code}`, problem ? { amount: 0, delivery: 0, problem } : limited(coupon.type, coupon.config));
  }

  usable.filter((v) => !isGift(v)).forEach(voucherResult);

  let pointsUsed = 0;
  if (input.points > 0) {
    const coupled = benefits.some((b) => b.kind === "COUPON") && !stacking.couponWithPoints;
    const value = toMinor(redeem.pointValue);
    const refuse = (message: string) => problems.push({ kind: "POINTS", refId: "", message });
    if (!value) refuse("Points are spent in the Reward Store here.");
    else if (coupled) refuse("Points cannot be used together with a coupon.");
    else if (input.points > input.balance) refuse("You do not have that many points.");
    else if (input.points < redeem.minPoints) refuse(`Use at least ${redeem.minPoints} points.`);
    else {
      const left = lines.reduce((sum, l) => sum + l.left, 0);
      const most = Math.min(left, room, Math.floor((subtotal * redeem.maxPercent) / 100));
      pointsUsed = Math.min(input.points, redeem.maxPoints ?? Infinity, Math.floor(most / value));
      if (pointsUsed < Math.max(1, redeem.minPoints)) { pointsUsed = 0; refuse("This order is too small to use points."); }
      else add("POINTS", "", `${pointsUsed} points`, { amount: spread(lines, pointsUsed * value), delivery: 0 });
    }
  }
  return { benefits, discount: fromMinor(given), deliveryFee: fromMinor(fee), pointsUsed, problems };
}

function freeValue(vouchers: VoucherRule[], lines: BenefitLine[]) {
  const open: OpenLine[] = lines.map((l) => ({ ...l, left: toMinor(l.unitPrice) * l.quantity, freed: 0 }));
  return vouchers.filter((v) => FREE_ITEM_TYPES.includes(v.type)).reduce((sum, v) => sum + apply(v.type, v.config, open, 0).amount, 0);
}

/** What a benefit is roughly worth in money, for "outstanding value" figures. */
export const configValue = (type: string, config: BenefitConfig, prices: Map<string, number>) =>
  type === "FIXED" ? (config.amount ?? 0)
    : config.menuItemId || config.comboDealId ? (prices.get(config.menuItemId ?? config.comboDealId!) ?? 0) * (config.quantity ?? 1)
    : (config.maxDiscount ?? 0);

/** Describes a benefit in a few words for cards and lists. */
export function describeBenefit(type: string, config: BenefitConfig, money: (value: number) => string, nameOf: (id: string) => string | undefined = () => undefined): string {
  const cap = config.maxDiscount ? `, up to ${money(config.maxDiscount)}` : "";
  if (type === "PERCENT") return `${config.percent ?? 0}% off${cap}`;
  if (type === "FIXED") return `${money(config.amount ?? 0)} off`;
  if (type === "BUY_X_GET_Y") return `Buy ${config.buy ?? 1}, get ${config.get ?? 1} free`;
  if (type === "CUSTOM") return config.note || "Ask our staff";
  const dish = nameOf(config.menuItemId ?? config.comboDealId ?? "");
  const label = BENEFIT_TYPES[type as BenefitType] ?? type;
  return dish ? `Free ${dish}` : label;
}
