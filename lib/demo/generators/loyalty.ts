import type { Prisma } from "@prisma/client";
import { standing, type LevelRule } from "@/lib/loyalty/levels";
import { eligibleSpending, pointsFor, spentBy, type EarnOrder } from "@/lib/loyalty/points";
import { programSchema, type Channel } from "@/lib/loyalty/program";
import { cardProgress, stampsFor, type CardRules } from "@/lib/loyalty/stamps";
import type { BenefitConfig, BenefitType } from "@/lib/loyalty/benefits";
import { demoRuleId } from "../config";
import { PointsBook } from "../loyalty-book";
import { SeededRandom } from "../prng";
import { money, type GeneratorContext, type World } from "../context";
import type { ComboRef } from "./menu";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const EXPIRY_DAYS = 180;
const STORE_POINTS = 50;
const REFERRAL_POINTS = 100;
const FIFTH_ORDER_POINTS = 50;
const LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

const SETTINGS = programSchema.parse({
  earn: { mode: "SPEND", spendPer: 100, pointsPer: 1, expiryDays: EXPIRY_DAYS }, redeem: { pointValue: 1, minPoints: 100 },
  birthday: { enabled: true, points: 100, daysBefore: 0 }, anniversary: { enabled: true, points: 50 },
  referral: { enabled: true, referrerPoints: REFERRAL_POINTS, refereePercent: 10, minOrder: 500 },
});

type Order = World["order"][number];
type Level = LevelRule & { name: string; multiplier: number };
interface Card { id: string; name: string; rules: CardRules; reward: { name: string; type: BenefitType; config: BenefitConfig }; rewardDays: number }
interface Member {
  customer: World["customer"][number];
  row: World["membership"][number] | null;
  book: PointsBook;
  level: Level | null;
  purchases: World["loyaltyPurchase"];
  stamps: Map<string, { stamps: number; at: Date }[]>;
}
type Invitation = World["referral"][number];

const LEVELS = [
  ["Bronze", "#a16207", "medal", 0, 1, 0, 0, ["1 point for every PKR 100"]],
  ["Silver", "#71717a", "shield", 10_000, 1.2, 0, 50, ["20% more points", "Birthday points"]],
  ["Gold", "#b45309", "award", 25_000, 1.5, 0, 100, ["50% more points", "Priority seating"]],
  ["Platinum", "#475569", "gem", 60_000, 1.75, 0, 200, ["75% more points", "Member-only rewards"]],
  ["VIP", "#18181b", "crown", 120_000, 2, 5, 300, ["Double points", "5% off every order"]],
] as const;

function levels(ctx: GeneratorContext): Level[] {
  return LEVELS.map(([name, color, icon, minSpend, multiplier, discountPercent, birthdayPoints, benefits], i) => {
    const id = ctx.id("level");
    ctx.world.membershipLevel.push({ id, restaurantId: ctx.restaurantId, name, color, icon, rank: i + 1, minSpend, multiplier, discountPercent, birthdayPoints, benefits: [...benefits] });
    return { id, name, rank: i + 1, minSpend, minOrders: 0, minPoints: 0, isActive: true, multiplier };
  });
}

/** A category that has dishes. Small demos do not fill every category, so each wish has its own stand-in. */
function categoryId(ctx: GeneratorContext, wish: string) {
  const { menuCategory, menuItem } = ctx.world;
  const used = menuCategory.filter((c) => menuItem.some((d) => d.categoryId === c.id));
  const standIns = ["Hot Beverages", "Desserts", "Fast Food", "Burgers", "Pizza"];
  return (used.find((c) => c.name === wish) ?? used[used.length - 1 - (standIns.indexOf(wish) % used.length)]).id!;
}
const categoryName = (ctx: GeneratorContext, wish: string) => ctx.world.menuCategory.find((c) => c.id === categoryId(ctx, wish))!.name;
const dishIn = (ctx: GeneratorContext, category: string) => ctx.world.menuItem.find((d) => d.categoryId === categoryId(ctx, category))!;

function rewards(ctx: GeneratorContext, top: Level[]) {
  const { world, restaurantId } = ctx;
  const add = (name: string, type: BenefitType, points: number, config: BenefitConfig, extra: Partial<World["loyaltyReward"][number]> = {}) => {
    const id = ctx.id("reward");
    world.loyaltyReward.push({ id, restaurantId, name, type, points, config: config as Prisma.InputJsonValue, claimed: 0, ...extra });
    return id;
  };
  const [drink, dessert, dish] = [dishIn(ctx, "Hot Beverages"), dishIn(ctx, "Desserts"), dishIn(ctx, "Fast Food")];
  const combo = (ctx.shared.combos as ComboRef[])[0];
  add("15% off your order", "PERCENT", STORE_POINTS, { percent: 15 }, { description: "15% off the food on one order." });
  add("PKR 300 off", "FIXED", 200, { amount: 300 }, { minOrder: 1000 });
  add(`Free ${drink.name}`, "FREE_DRINK", 120, { menuItemId: drink.id, quantity: 1 });
  add(`Free ${dessert.name}`, "FREE_DESSERT", 250, { menuItemId: dessert.id, quantity: 1 });
  add(`Free ${dish.name}`, "FREE_DISH", 400, { menuItemId: dish.id, quantity: 1 }, { quantity: 50, perCustomer: 2 });
  add("Free size upgrade", "FREE_UPGRADE", 100, {});
  add("Free add-on", "FREE_ADDON", 80, {});
  if (combo) add(`${combo.name} on the house`, "FREE_COMBO", 900, { comboDealId: combo.id, quantity: 1 }, { levelIds: top.map((l) => l.id), quantity: 10 });
  add("Free delivery", "FREE_DELIVERY", 60, {}, { channels: ["DELIVERY"] });
  add("Meet the chef", "CUSTOM", 600, { note: "A short kitchen tour with our head chef. Book it with the manager." }, { quantity: 5 });
}

function offers(ctx: GeneratorContext, top: Level[]) {
  const { world, restaurantId, now, days } = ctx;
  const from = (n: number) => new Date(now.getTime() + n * DAY);
  const add = (code: string | null, name: string, type: BenefitType, config: BenefitConfig, extra: Partial<World["loyaltyOffer"][number]> = {}) => {
    const id = ctx.id("offer");
    world.loyaltyOffer.push({ id, restaurantId, kind: code ? "COUPON" : "HAPPY_HOUR", code, name, type, config: config as Prisma.InputJsonValue, createdByName: "Demo Manager", createdAt: from(-days - 1), ...extra });
    return id;
  };
  const burgers = [categoryId(ctx, "Burgers")];
  const food15 = add("FOOD15", "15% off your food", "PERCENT", { percent: 15 }, { startsAt: from(-days - 1), endsAt: from(45) });
  add("WELCOME20", "20% off your first order", "PERCENT", { percent: 20, maxDiscount: 500 }, { minOrder: 1000, firstOrderOnly: true, perCustomer: 1 });
  add("FREEDEL", "Free delivery", "FREE_DELIVERY", {}, { minOrder: 1500, channels: ["DELIVERY"], endsAt: from(20) });
  add("BURGER21", "Buy 2 burgers, get 1 free", "BUY_X_GET_Y", { buy: 2, get: 1, categoryIds: burgers }, { endsAt: from(30) });
  add("BIRTHDAY25", "25% off on your birthday", "PERCENT", { percent: 25, maxDiscount: 1000 }, { birthdayOnly: true, perCustomer: 1 });
  add("GOLD500", "PKR 500 off for top members", "FIXED", { amount: 500 }, { minOrder: 2500, levelIds: top.map((l) => l.id), usageLimit: 100, perCustomer: 1 });
  const comeBack = add("COMEBACK20", "20% off when you come back", "PERCENT", { percent: 20, maxDiscount: 800 }, { usageLimit: 500, perCustomer: 1 });
  add("SUMMER10", "Summer 10% off", "PERCENT", { percent: 10 }, { startsAt: from(-days - 40), endsAt: from(-10) });
  add("FLASH50", "Flash sale", "FIXED", { amount: 50 }, { isActive: false });
  add(null, `Afternoon ${categoryName(ctx, "Hot Beverages")}`, "PERCENT", { percent: 20, categoryIds: [categoryId(ctx, "Hot Beverages")] }, { window: { days: [1, 2, 3, 4, 5], from: "15:00", to: "18:00" } });
  add(null, `Late night ${categoryName(ctx, "Pizza")}`, "PERCENT", { percent: 15, categoryIds: [categoryId(ctx, "Pizza")] }, { window: { days: [5, 6], from: "23:00", to: "01:00" } });
  return { food15, comeBack };
}

function stampCards(ctx: GeneratorContext): Card[] {
  const drink = dishIn(ctx, "Hot Beverages");
  const burger = dishIn(ctx, "Burgers");
  const add = (name: string, description: string, rules: Partial<CardRules> & Pick<CardRules, "mode" | "target">, reward: Card["reward"]): Card => {
    const id = ctx.id("stampcard");
    const full: CardRules = { productIds: [], categoryIds: [], minOrder: 0, validDays: 120, repeatable: true, ...rules };
    ctx.world.stampCard.push({ id, restaurantId: ctx.restaurantId, name, description, ...full, reward: reward as unknown as Prisma.InputJsonValue, rewardDays: 45 });
    return { id, name, rules: full, reward, rewardDays: 45 };
  };
  return [
    add(`${categoryName(ctx, "Hot Beverages")} card`, `Buy 5 from ${categoryName(ctx, "Hot Beverages")} for a free ${drink.name}.`, { mode: "QUANTITY", target: 5, categoryIds: [categoryId(ctx, "Hot Beverages")] }, { name: `Free ${drink.name}`, type: "FREE_DRINK", config: { menuItemId: drink.id, quantity: 1 } }),
    add("Burger card", `Buy 8 from ${categoryName(ctx, "Burgers")} for a free ${burger.name}.`, { mode: "QUANTITY", target: 8, categoryIds: [categoryId(ctx, "Burgers")] }, { name: `Free ${burger.name}`, type: "FREE_DISH", config: { menuItemId: burger.id, quantity: 1 } }),
    add("Regular visitor", "Ten visits above PKR 1,000 earn 20% off.", { mode: "VISIT", target: 10, minOrder: 1000 }, { name: "20% off your order", type: "PERCENT", config: { percent: 20 } }),
  ];
}

/** The customer each line was for. Only the person who ordered is known as a customer in a demo group. */
function linesOf(ctx: GeneratorContext) {
  const { world } = ctx;
  const category = new Map(world.menuItem.map((d) => [d.id, d.categoryId]));
  const items = Map.groupBy(world.orderItem, (i) => i.orderId);
  const shares = new Map(world.orderItemShare.map((s) => [s.orderItemId, s]));
  const people = Map.groupBy(world.guestParticipant, (p) => p.sessionId);
  return (order: Order) => (items.get(order.id!) ?? []).map((item) => {
    const group = people.get(order.diningSessionId ?? "") ?? [];
    const customerOf = (id: string) => group.find((p) => p.id === id)?.customerId ?? "";
    const share = shares.get(item.id!);
    const chosen = (share?.sharedWith as string[] | undefined) ?? [];
    const owners = !share?.participantId ? [order.customerId!] : !share.isShared ? [customerOf(share.participantId)] : (chosen.length ? chosen : group.map((p) => p.id!)).map(customerOf);
    return { menuItemId: item.menuItemId ?? null, categoryId: category.get(item.menuItemId ?? "") ?? null, price: Number(item.unitPrice) * item.quantity!, quantity: item.quantity!, unitPrice: Number(item.unitPrice), owners };
  });
}

/**
 * Replays every demo order through the loyalty rules in the order it happened. Balances,
 * levels, stamps and vouchers come out of that history instead of being made up.
 */
export function loyalty(ctx: GeneratorContext) {
  const { world, restaurantId, rng, now } = ctx;
  const secrets = new SeededRandom(`${restaurantId}:cards`);
  const text = (from: string, length: number) => Array.from({ length }, () => from[secrets.int(0, from.length - 1)]).join("");
  const ladder = levels(ctx);
  rewards(ctx, ladder.slice(3));
  const { food15, comeBack } = offers(ctx, ladder.slice(2));
  const cards = stampCards(ctx);
  const store = world.loyaltyReward[0];
  world.loyaltyProgram.push({ id: `${restaurantId}_loyalty`, restaurantId, settings: SETTINGS, openedAt: now });
  world.loyaltyTransaction.length = 0;

  const members = new Map<string, Member>(world.customer.map((customer) => [customer.id!, { customer, row: null, book: new PointsBook(ctx, customer.id!), level: null, purchases: [], stamps: new Map() }]));
  const invitations = new Map<string, Invitation>();
  const onOrder = new Map<string, World["voucher"][number]>();
  const fifth: { customerId: string; at: Date }[] = [];
  const lines = linesOf(ctx);
  const refunded = new Set(world.payment.filter((p) => p.status === "REFUNDED").map((p) => p.orderId));
  const expiry = (at: Date) => new Date(at.getTime() + EXPIRY_DAYS * DAY);
  const log = (customerId: string, kind: string, createdAt: Date, extra: object = {}) => world.membershipEvent.push({ id: ctx.id("memberevent"), restaurantId, customerId, kind, createdAt, ...extra });

  const review = (member: Member, at: Date, lowered = false) => {
    const recent = member.purchases.filter((p) => p.counts && (p.completedAt as Date).getTime() >= at.getTime() - SETTINGS.levels.periodDays! * DAY);
    const stats = { spend: recent.reduce((s, p) => s + Number(p.amount), 0), orders: recent.length, points: recent.reduce((s, p) => s + p.points!, 0) };
    const { level, change } = standing({ levels: ladder, stats, current: member.level, until: null, locked: false, now: at, rules: SETTINGS.levels, refunded: lowered });
    if (!change) return;
    log(member.customer.id!, change, at, { fromLevel: member.level?.name ?? null, toLevel: level?.name ?? null });
    member.level = level;
    Object.assign(member.row!, { levelId: level?.id ?? null, levelSince: at, levelUntil: level ? new Date(at.getTime() + SETTINGS.levels.validDays * DAY) : null });
  };
  const join = (member: Member, at: Date, source: string) => {
    if (member.row) return;
    member.row = { id: ctx.id("member"), restaurantId, customerId: member.customer.id!, number: `M${text(LETTERS, 8)}`, cardToken: text("0123456789abcdef", 32), referralCode: text(LETTERS, 8), status: "ACTIVE", source, joinedAt: at };
    world.membership.push(member.row);
    log(member.customer.id!, "JOINED", at);
    review(member, at);
  };
  const voucher = (member: Member, at: Date, data: { key: string; source: string; sourceId: string; name: string; type: string; config: unknown; days: number; points?: number }) => {
    const { days, config, ...rest } = data;
    const expiresAt = new Date(at.getTime() + days * DAY);
    const row: World["voucher"][number] = { id: ctx.id("voucher"), restaurantId, customerId: member.customer.id!, ...rest, config: config as Prisma.InputJsonValue, status: expiresAt <= now ? "EXPIRED" : "ACTIVE", expiresAt, createdAt: at };
    world.voucher.push(row);
    return row;
  };
  /** Swaps points for the first reward of the store. The points stay set aside until the voucher is used. */
  const claim = (member: Member, at: Date, orderId?: string) => {
    const id = member.customer.id!;
    const row = voucher(member, at, { key: `claim:${id}:${ctx.id("claim")}`, source: "REWARD", sourceId: store.id!, name: store.name, type: store.type, config: store.config, days: 30, points: STORE_POINTS });
    member.book.post({ type: "RESERVED", points: -STORE_POINTS, key: `hold:voucher:${row.id}`, reason: `Set aside: ${store.name}`, at });
    store.claimed!++;
    if (orderId) Object.assign(row, { status: "HELD", orderId });
    return row;
  };

  const placed = (order: Order) => {
    const member = members.get(order.customerId!)!;
    const at = order.createdAt as Date;
    member.book.expire(at);
    const usesPoints = member.row && !refunded.has(order.id!) && member.book.balance >= STORE_POINTS;
    const held = usesPoints ? claim(member, at, order.id) : null;
    world.orderBenefit.push({
      id: ctx.id("benefit"), restaurantId, orderId: order.id!, customerId: order.customerId, kind: held ? "VOUCHER" : "COUPON", refId: held?.id ?? food15, label: held ? store.name : "Coupon FOOD15",
      amount: Number(order.discountAmount), status: order.status !== "COMPLETED" ? "HELD" : refunded.has(order.id!) ? "RELEASED" : "USED", createdAt: at,
    });
    if (held) onOrder.set(order.id!, held);
  };
  const settle = (order: Order, member: Member, usedAt: Date) => {
    const held = onOrder.get(order.id!);
    if (!held) return;
    Object.assign(held, { status: "USED", usedAt });
    const move = { at: usedAt, orderId: order.id, internal: true };
    member.book.post({ ...move, type: "RELEASED", points: STORE_POINTS, key: `settle:voucher:${held.id}`, reason: `Released to use: ${store.name}` });
    member.book.post({ ...move, type: "REDEEMED", points: -STORE_POINTS, key: `use:voucher:${held.id}`, reason: `Used: ${store.name}` });
  };

  const figures = (order: Order, paid: number): EarnOrder => ({
    channel: order.orderType as Channel, subtotal: Number(order.subtotal), discount: Number(order.discountAmount), tax: Number(order.taxAmount), service: Number(order.serviceCharge), delivery: Number(order.deliveryFee), total: Number(order.totalAmount), paid, lines: lines(order),
  });

  const completed = (order: Order) => {
    const member = members.get(order.customerId!)!;
    const { id: customerId } = member.customer as { id: string };
    const at = order.completedAt as Date;
    const bill = figures(order, Number(order.totalAmount));
    const amount = spentBy(bill, customerId);
    settle(order, member, at);
    if (amount <= 0) return;
    join(member, at, "ORDER");
    const points = pointsFor(eligibleSpending(bill, SETTINGS.earn).get(customerId) ?? 0, SETTINGS.earn, member.level?.multiplier ?? 1);
    const purchase: World["loyaltyPurchase"][number] = { id: ctx.id("purchase"), restaurantId, customerId, orderId: order.id!, channel: order.orderType!, amount, points, counts: true, completedAt: at };
    world.loyaltyPurchase.push(purchase);
    member.purchases.push(purchase);
    const source = { type: "ORDER", id: order.id! };
    if (points) member.book.post({ type: "EARNED", points, key: `earn:${order.id}:${customerId}:0`, reason: `Earned on order ${order.orderNumber}`, at, orderId: order.id, source, expiresAt: expiry(at) });

    const undone = refunded.has(order.id!);
    stamp(member, order, amount, undone, at);
    review(member, at);
    if (undone) return void lower(member, order, purchase, 0, at, source);
    qualify(member, order, amount, at);
    if (member.purchases.filter((p) => p.counts).length === 5) {
      member.book.post({ type: "CAMPAIGN_BONUS", points: FIFTH_ORDER_POINTS, key: `auto:${demoRuleId(restaurantId, "fifth")}:once:${customerId}:0`, reason: "Fifth order thank you", at, source: { type: "AUTOMATION", id: demoRuleId(restaurantId, "fifth") }, expiresAt: expiry(at) });
      fifth.push({ customerId, at });
    }
  };

  const lower = (member: Member, order: Order, purchase: World["loyaltyPurchase"][number], amount: number, at: Date, source: { type: string; id: string }) => {
    const left = amount ? Math.floor((purchase.points! * amount) / Number(purchase.amount)) : 0;
    const back = purchase.points! - left;
    Object.assign(purchase, { amount, points: left, counts: amount > 0 });
    if (back) member.book.post({ type: "REVERSED", points: -back, key: `reverse:${order.id}:${member.customer.id}:0`, reason: `Taken back from ${order.orderNumber}: refunded`, at, orderId: order.id, source, upToBalance: true });
    review(member, at, true);
  };

  const stamp = (member: Member, order: Order, amount: number, undone: boolean, at: Date) => {
    const mine = lines(order).filter((l) => l.owners[0] === member.customer.id);
    for (const card of cards) {
      const stamps = stampsFor(card.rules, mine, amount);
      if (!stamps) continue;
      world.stampEvent.push({ id: ctx.id("stamp"), restaurantId, cardId: card.id, customerId: member.customer.id!, orderId: order.id!, stamps: undone ? 0 : stamps, createdAt: at });
      if (undone) continue;
      const events = member.stamps.get(card.id) ?? [];
      const before = cardProgress(card.rules, events, at).completed;
      events.push({ stamps, at });
      member.stamps.set(card.id, events);
      for (let n = before + 1; n <= cardProgress(card.rules, events, at).completed; n++) {
        voucher(member, at, { key: `stamp:${card.id}:${member.customer.id}:${n}`, source: "STAMP", sourceId: card.id, ...card.reward, days: card.rewardDays });
      }
    }
  };

  const qualify = (member: Member, order: Order, amount: number, at: Date) => {
    const invitation = invitations.get(member.customer.id!);
    if (invitation?.status !== "JOINED" || amount < SETTINGS.referral.minOrder) return;
    Object.assign(invitation, { status: "QUALIFIED", orderId: order.id, qualifiedAt: at });
    members.get(invitation.referrerId)!.book.post({ type: "REFERRAL_BONUS", points: REFERRAL_POINTS, key: `referral:${invitation.id}:${order.id}`, reason: "A friend you invited placed an order", at, source: { type: "REFERRAL", id: invitation.id! }, expiresAt: expiry(at) });
  };

  const timeline: { at: Date; run: () => void }[] = [];
  const ordered = world.order.filter((o) => o.customerId && o.status !== "CANCELLED");
  for (const order of ordered) {
    if (Number(order.discountAmount) > 0) timeline.push({ at: order.createdAt as Date, run: () => placed(order) });
    if (order.status === "COMPLETED") timeline.push({ at: order.completedAt as Date, run: () => completed(order) });
  }
  for (const refund of world.paymentRefund) {
    const order = ordered.find((o) => o.id === refund.orderId);
    if (!order || refunded.has(order.id!)) continue;
    const at = new Date(Math.max((refund.createdAt as Date).getTime(), (order.completedAt as Date).getTime() + 1));
    timeline.push({ at, run: () => {
      const member = members.get(order.customerId!)!;
      const purchase = member.purchases.find((p) => p.orderId === order.id);
      if (purchase) lower(member, order, purchase, spentBy(figures(order, money(Number(order.totalAmount) - Number(refund.amount))), member.customer.id!), at, { type: "ORDER", id: order.id! });
    } });
  }

  // A few customers came through a friend who was already a member.
  const seen = new Set<string>();
  const firstVisits = ordered.filter((o) => o.status === "COMPLETED" && !refunded.has(o.id!) && !seen.has(o.customerId!) && seen.add(o.customerId!));
  const invited = firstVisits.slice(Math.ceil(firstVisits.length / 3)).filter((_, i) => i % 6 === 0);
  invited.forEach((order, i) => {
    const id = ctx.id("referral");
    invitations.set(order.customerId!, { id, restaurantId, referrerId: firstVisits[i % Math.max(1, Math.floor(firstVisits.length / 4))].customerId!, refereeId: order.customerId!, status: "JOINED", createdAt: new Date((order.createdAt as Date).getTime() - 5 * 60_000) });
  });

  timeline.sort((a, b) => a.at.getTime() - b.at.getTime()).forEach((step) => step.run());

  // A house favourite the owner moved to the top by hand, when nobody got there alone.
  const best = [...members.values()].filter((m) => m.row).sort((a, b) => (b.level?.rank ?? 0) - (a.level?.rank ?? 0) || b.purchases.length - a.purchases.length)[0];
  const highest = ladder[ladder.length - 1];
  if (best && best.level !== highest) {
    log(best.customer.id!, "ASSIGNED", now, { fromLevel: best.level?.name ?? null, toLevel: highest.name, reason: "Friend of the house", actorName: "Demo Owner" });
    best.level = highest;
    Object.assign(best.row!, { levelId: highest.id, levelSince: now, levelUntil: new Date(now.getTime() + SETTINGS.levels.validDays * DAY), levelLocked: true });
  }

  const ago = (hours: number) => new Date(now.getTime() - hours * HOUR);
  const newcomers = [...members.values()].filter((m) => !m.row);
  newcomers.filter((_, i) => i % 2 === 0).forEach((member) => join(member, new Date(Math.max((member.customer.createdAt as Date).getTime(), ago(24 * 60).getTime())), "WEB"));
  const inviters = [...members.values()].filter((m) => m.purchases.length);
  newcomers.filter((m) => m.row).slice(0, 4).forEach((member, i) => {
    if (!inviters[i]) return;
    voucher(member, ago(30 + i), { key: `referral-welcome:${member.customer.id}`, source: "REFERRAL", sourceId: "", name: "10% off your first order", type: "PERCENT", config: { percent: 10, maxDiscount: 500 }, days: 30 });
    invitations.set(member.customer.id!, { id: ctx.id("referral"), restaurantId, referrerId: inviters[i].customer.id!, refereeId: member.customer.id!, status: "JOINED", createdAt: ago(30 + i) });
  });
  world.referral.push(...invitations.values());

  const active = [...members.values()].filter((m) => m.row && m.purchases.length);
  active.forEach((m) => m.book.expire(ago(3)));
  active.filter((_, i) => i % 9 === 0).forEach((m, i) => m.book.post({ type: "CAMPAIGN_BONUS", points: 60, key: `bonus:${m.customer.id}`, reason: "Weekend bonus", at: ago(3), expiresAt: new Date(now.getTime() + (3 + (i % 8)) * DAY) }));
  active.filter((_, i) => i % 23 === 5).forEach((m) => m.book.post({ type: "ADJUSTMENT", points: 40, key: `adjust:${m.customer.id}`, reason: "Order was not recorded on a busy evening", at: ago(2), actorName: "Demo Manager", expiresAt: expiry(now) }));
  active.filter((m, i) => i % 7 === 3 && m.book.balance >= STORE_POINTS).forEach((m) => claim(m, ago(1)));

  // Birthdays spread over the year, with some in the coming days.
  const people = [...members.values()].filter((m) => m.row);
  people.filter((_, i) => i % 2 === 0).forEach((member, i) => {
    const birthday = new Date(now.getTime() + (i < 6 ? i + 1 : rng.int(10, 350)) * DAY);
    Object.assign(member.row!, { birthMonth: birthday.getUTCMonth() + 1, birthDay: birthday.getUTCDate() });
  });
  people.filter((_, i) => i % 11 === 0).forEach((member, i) => {
    const date = new Date(now.getTime() + (i + 2) * 9 * DAY);
    Object.assign(member.row!, { anniversaryMonth: date.getUTCMonth() + 1, anniversaryDay: date.getUTCDate() });
  });
  const paused = people.find((m) => !m.purchases.length);
  if (paused) {
    Object.assign(paused.row!, { status: "SUSPENDED", statusReason: "Asked us to pause the membership" });
    log(paused.customer.id!, "SUSPENDED", ago(5), { reason: "Asked us to pause the membership", actorName: "Demo Manager" });
  }

  recoveryDessert(ctx, members, join, voucher);
  for (const member of members.values()) member.customer.loyaltyPoints = member.book.balance;
  ctx.shared.loyalty = { fifth, comeBack, food15, levels: ladder };
}

/** An approved apology waiting in a customer's wallet, for demos that also have complaints. */
function recoveryDessert(
  ctx: GeneratorContext, members: Map<string, Member>, join: (member: Member, at: Date, source: string) => void,
  voucher: (member: Member, at: Date, data: { key: string; source: string; sourceId: string; name: string; type: string; config: unknown; days: number }) => unknown,
) {
  const { world, restaurantId, now } = ctx;
  const complaint = world.complaint.find((c) => c.customerId && c.status === "IN_PROGRESS");
  if (!complaint) return;
  const dessert = dishIn(ctx, "Desserts");
  const at = new Date(now.getTime() - HOUR);
  const id = ctx.id("recovery");
  world.serviceRecovery.push({
    id, restaurantId, complaintId: complaint.id!, customerId: complaint.customerId, type: "COMPLIMENTARY_DESSERT", reason: `Apology for: ${complaint.title}`, status: "APPROVED", value: Number(dessert.basePrice), menuItemId: dessert.id,
    requestedByName: "Demo Waiter", reviewedByName: "Demo Manager", reviewedAt: at, createdAt: at,
  });
  const member = members.get(complaint.customerId!)!;
  join(member, at, "RECOVERY");
  voucher(member, at, { key: `recovery:${id}`, source: "RECOVERY", sourceId: id, name: `Complimentary ${dessert.name}`, type: "FREE_DISH", config: { menuItemId: dessert.id, quantity: 1 }, days: 60 });
}
