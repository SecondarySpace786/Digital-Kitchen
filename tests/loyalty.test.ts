import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { translator } from "@/lib/cx/i18n";
import { applyBenefits, GUEST, inWindow, offerProblem, type BenefitInput, type BenefitLine, type OfferRule, type VoucherRule } from "@/lib/loyalty/benefits";
import { levelFor, nextLevel, qualifies, standing, type LevelRule } from "@/lib/loyalty/levels";
import { eligibleSpending, pointsFor, spentBy, withinLimits, type EarnOrder } from "@/lib/loyalty/points";
import { parseProgram, programSchema } from "@/lib/loyalty/program";
import { cardProgress, stampsFor, type CardRules } from "@/lib/loyalty/stamps";
import { billTotals } from "@/lib/bill-totals";
import { benefitWords } from "@/features/rewards/words";

const settings = (data: object = {}) => programSchema.parse(data);
const spend = settings({ earn: { mode: "SPEND" } }).earn;
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);

describe("points", () => {
  const order = (data: Partial<EarnOrder> = {}): EarnOrder => ({ channel: "DINE_IN", subtotal: 1000, discount: 0, tax: 100, service: 50, delivery: 0, total: 1150, paid: 1150, lines: [{ menuItemId: "a", categoryId: "c", price: 1000, owners: ["me"] }], ...data });
  const mine = (data: Partial<EarnOrder>, earn = spend) => eligibleSpending(order(data), earn).get("me") ?? 0;

  it("gives whole points for whole blocks, and multiplies after that", () => {
    assert.deepEqual([99.99, 100, 199, 2000].map((n) => pointsFor(n * 100, spend)), [0, 1, 1, 20]);
    assert.equal(pointsFor(200_000, spend, 1.5), 30);
    assert.equal(pointsFor(1000 * 100, spend, 1.1), 11, "no binary dust");
    assert.equal(pointsFor(500_000, { ...spend, maxPerOrder: 25 }), 25);
  });
  it("counts food after discounts, without tax or service unless the owner says so", () => {
    assert.equal(mine({}), 100_000);
    assert.equal(mine({ discount: 200, total: 920, paid: 920 }), 80_000);
    assert.equal(mine({}, { ...spend, onTax: true, onService: true }), 115_000);
    assert.equal(mine({ discount: 200, total: 920, paid: 920 }, { ...spend, onDiscounted: false }), 0);
  });
  it("counts only money that was kept", () => {
    assert.equal(mine({ paid: 575 }), 50_000);
    assert.equal(mine({ paid: 0 }), 0);
  });
  it("obeys minimum, channel and dish rules", () => {
    assert.equal(mine({}, { ...spend, minOrder: 1001 }), 0);
    assert.equal(mine({}, { ...spend, channels: ["DELIVERY"] }), 0);
    assert.equal(mine({}, { ...spend, excludeProducts: ["a"] }), 0);
    assert.equal(mine({}, { ...spend, excludeCategories: ["c"] }), 0);
    assert.equal(mine({}, { ...spend, includeProducts: ["b"] }), 0);
  });
  it("splits a shared dish evenly", () => {
    const shared = order({ lines: [{ menuItemId: "a", categoryId: null, price: 1000, owners: ["me", "you"] }] });
    assert.deepEqual([...eligibleSpending(shared, spend).values()], [50_000, 50_000]);
    assert.equal(spentBy(shared, "me"), 500);
    assert.equal(spentBy(shared, "stranger"), 0);
  });
  it("stops at the daily and balance limits", () => {
    const earn = { ...spend, maxPerDay: 50, maxBalance: 1000 };
    assert.deepEqual([withinLimits(30, earn, 30, 0), withinLimits(30, earn, 60, 0), withinLimits(30, earn, 0, 990)], [20, 0, 10]);
  });
});

describe("membership levels", () => {
  const level = (id: string, rank: number, data: Partial<LevelRule> = {}): LevelRule => ({ id, rank, minSpend: 0, minOrders: 0, minPoints: 0, isActive: true, ...data });
  const [bronze, silver, gold] = [level("b", 1), level("s", 2, { minSpend: 5000, minOrders: 3 }), level("g", 3, { minSpend: 10_000 })];
  const all = [bronze, silver, gold];
  const stats = (n: number, orders = 9) => ({ spend: n, orders, points: 0 });

  it("asks for everything or for anything", () => {
    assert.equal(qualifies(silver, stats(6000, 1), "ALL"), false);
    assert.equal(qualifies(silver, stats(6000, 1), "ANY"), true);
  });
  it("reaches a higher level even when a lower one is not met", () => {
    assert.equal(levelFor(all, stats(10_000, 1), "ALL")?.id, "g");
    assert.equal(levelFor([bronze, silver, { ...gold, isActive: false }], stats(10_000), "ALL")?.id, "s");
  });
  it("shows how far the next level is", () => {
    assert.equal(nextLevel(all, 1, stats(4000, 3), "ALL")?.percent, 80);
    assert.equal(nextLevel(all, 3, stats(0), "ALL"), null);
  });
  it("upgrades at once and downgrades only after the grace period or a refund", () => {
    const rules = { match: "ALL" as const, downgrade: true, graceDays: 30 };
    const base = { levels: all, stats: stats(0), current: gold, until: new Date(T0), locked: false, rules };
    assert.equal(standing({ ...base, current: bronze, stats: stats(10_000), now: new Date(T0) }).change, "UPGRADED");
    assert.equal(standing({ ...base, now: new Date(T0 + 29 * DAY) }).level?.id, "g");
    assert.equal(standing({ ...base, now: new Date(T0 + 31 * DAY) }).level?.id, "b");
    assert.equal(standing({ ...base, now: new Date(T0 - DAY), refunded: true }).change, "DOWNGRADED");
    assert.equal(standing({ ...base, now: new Date(T0 - DAY), refunded: true, locked: true }).change, null, "a level given by staff stays");
    assert.equal(standing({ ...base, stats: stats(10_000), now: new Date(T0 + DAY) }).change, "RENEWED");
  });
});

describe("stamp cards", () => {
  const card: CardRules = { mode: "QUANTITY", target: 5, productIds: ["coffee"], categoryIds: [], minOrder: 0, validDays: 30, repeatable: true };
  const cup = (quantity: number, unitPrice = 300) => ({ menuItemId: "coffee", categoryId: null, quantity, unitPrice });
  const on = (day: number, stamps: number) => ({ stamps, at: new Date(T0 + day * DAY) });
  const now = new Date(T0 + 10 * DAY);

  it("counts paid matching dishes, or one per visit", () => {
    assert.equal(stampsFor(card, [cup(2), cup(1, 0), { ...cup(4), menuItemId: "tea" }], 900), 2);
    assert.equal(stampsFor({ ...card, mode: "VISIT" }, [cup(3)], 900), 1);
    assert.equal(stampsFor({ ...card, minOrder: 1000 }, [cup(3)], 900), 0);
  });
  it("carries extra stamps to the next card", () => {
    const progress = cardProgress(card, [on(1, 4), on(2, 3)], now);
    assert.deepEqual([progress.completed, progress.current], [1, 2]);
  });
  it("gives the same answer in any order, and forgets stamps that ran out", () => {
    assert.deepEqual(cardProgress(card, [on(2, 3), on(1, 4)], now), cardProgress(card, [on(1, 4), on(2, 3)], now));
    assert.equal(cardProgress(card, [on(1, 4)], new Date(T0 + 40 * DAY)).current, 0);
  });
  it("finishes once when it cannot be repeated", () => {
    const progress = cardProgress({ ...card, repeatable: false }, [on(1, 5), on(2, 5)], now);
    assert.deepEqual([progress.completed, progress.finished], [1, true]);
  });
});

const line = (id: string, unitPrice: number, quantity = 1, data: Partial<BenefitLine> = {}): BenefitLine => ({ id, menuItemId: id, comboDealId: null, categoryId: null, variantId: null, modifierIds: [], quantity, unitPrice, ...data });
const offer = (data: Partial<OfferRule>): OfferRule => ({ id: "o", kind: "COUPON", code: "CODE", name: "Offer", type: "PERCENT", config: {}, minOrder: 0, firstOrderOnly: false, birthdayOnly: false, levelIds: [], customerIds: [], channels: [], startsAt: null, endsAt: null, window: null, usageLimit: null, perCustomer: null, isActive: true, used: 0, usedByCustomer: 0, ...data });
const voucher = (data: Partial<VoucherRule>): VoucherRule => ({ id: "v", name: "Voucher", source: "REWARD", type: "FIXED", config: { amount: 100 }, minOrder: 0, channels: [], expiresAt: null, ...data });
const clock = { at: new Date(T0), day: 4, minute: 12 * 60 };
const bill = (data: Partial<BenefitInput> = {}, program: object = {}) => applyBenefits({ lines: [line("a", 1000)], channel: "DINE_IN", clock, shopper: GUEST, happyHours: [], coupon: null, vouchers: [], points: 0, balance: 0, deliveryFee: 0, settings: settings(program), ...data });

describe("offers", () => {
  const why = (rule: Partial<OfferRule>, shopper: object = {}, subtotal = 1000) => offerProblem(offer(rule), { channel: "DINE_IN", clock, shopper: { ...GUEST, id: "me", ...shopper }, subtotal });

  it("says why it cannot be used", () => {
    assert.match(why({ endsAt: new Date(T0) })!, /expired/, "over at the end time itself");
    assert.equal(why({ endsAt: new Date(T0 + 1) }), null);
    assert.match(why({ startsAt: new Date(T0 + 1) })!, /not started/);
    assert.match(why({ usageLimit: 5, used: 5 })!, /fully used/);
    assert.match(why({ perCustomer: 1, usedByCustomer: 1 })!, /already used/);
    assert.match(why({ perCustomer: 1 }, { id: null })!, /Confirm who you are/);
    assert.match(why({ firstOrderOnly: true }, { priorOrders: 1 })!, /first order/);
    assert.match(why({ birthdayOnly: true })!, /birthday/);
    assert.match(why({ customerIds: ["you"] })!, /another customer/);
    assert.match(why({ levelIds: ["gold"] }, { levelId: null })!, /membership levels/, "an unknown level is not let through");
    assert.match(why({ channels: ["DELIVERY"] })!, /kind of order/);
    assert.match(why({ minOrder: 1500 }, {}, 1499.99)!, /at least 1500/);
    assert.equal(why({ minOrder: 1500 }, {}, 1500), null);
  });
  it("runs a window from its start up to its end, also past midnight", () => {
    const at = (day: number, time: string) => ({ day, minute: Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) });
    const tea = { days: [1], from: "15:00", to: "18:00" };
    assert.deepEqual(["14:59", "15:00", "17:59", "18:00"].map((t) => inWindow(tea, at(1, t))), [false, true, true, false]);
    assert.equal(inWindow(tea, at(2, "16:00")), false);
    const late = { days: [5], from: "22:00", to: "02:00" };
    assert.deepEqual([at(5, "23:00"), at(6, "01:59"), at(6, "02:00"), at(5, "01:00"), at(6, "23:00")].map((t) => inWindow(late, t)), [true, true, false, false, false]);
  });
});

describe("a bill with offers", () => {
  const happy = (data: Partial<OfferRule>) => offer({ kind: "HAPPY_HOUR", code: null, ...data });
  const silver = { ...GUEST, id: "me", levelId: "s", levelName: "Silver", levelPercent: 10 };

  it("2,000 less 10% level less 100 coupon is 1,700, and 1,955 with tax and service", () => {
    const result = bill({ lines: [line("a", 2000)], shopper: silver, coupon: offer({ type: "FIXED", config: { amount: 100 } }) });
    assert.deepEqual(result.benefits.map((b) => [b.kind, b.amount]), [["LEVEL", 200], ["COUPON", 100]]);
    assert.deepEqual(billTotals(2000, result.discount, 10, 5), { taxAmount: 170, serviceCharge: 85, totalAmount: 1955 });
  });
  it("never adds overlapping happy hours: each dish takes the best", () => {
    const result = bill({ lines: [line("a", 1000), line("b", 1000)], happyHours: [happy({ id: "all", config: { percent: 10 } }), happy({ id: "b", config: { percent: 30, productIds: ["b"] } })] });
    assert.deepEqual(result.benefits.map((b) => [b.refId, b.amount]).sort(), [["all", 100], ["b", 300]]);
  });
  it("keeps the better of two offers that cannot be combined, and says so", () => {
    const happyHours = [happy({ id: "h", config: { percent: 20 } })];
    const worse = bill({ happyHours, coupon: offer({ config: { percent: 10 } }) });
    assert.deepEqual([worse.discount, worse.problems.length], [200, 1]);
    assert.equal(bill({ happyHours, coupon: offer({ config: { percent: 30 } }) }).discount, 300);
    assert.equal(bill({ happyHours, coupon: offer({ config: { percent: 10 } }) }, { stacking: { couponWithHappyHour: true } }).discount, 280);
  });
  it("takes the cheapest dish off a buy one get one", () => {
    const coupon = offer({ type: "BUY_X_GET_Y", config: { buy: 1, get: 1 } });
    assert.equal(bill({ lines: [line("a", 900), line("b", 400)], coupon }).discount, 400);
    assert.equal(bill({ lines: [line("a", 500, 5)], coupon }).discount, 1000);
    assert.equal(bill({ coupon }).problems.length, 1);
  });
  it("prices upgrades and add-ons from the dish that was ordered", () => {
    const large = line("a", 1200, 1, { variantId: "l", variantPrice: 200, modifierIds: ["cheese"], modifierPrices: { cheese: 80 } });
    assert.equal(bill({ lines: [large], vouchers: [voucher({ type: "FREE_UPGRADE", config: {} })] }).discount, 200);
    assert.equal(bill({ lines: [large], vouchers: [voucher({ type: "FREE_ADDON", config: { modifierId: "cheese" } })] }).discount, 80);
  });
  it("free delivery removes the fee and is not a food discount", () => {
    const result = bill({ deliveryFee: 150, coupon: offer({ type: "FREE_DELIVERY" }) });
    assert.deepEqual([result.discount, result.deliveryFee], [0, 0]);
  });
  it("never goes below zero, and obeys the owner's limit for one bill", () => {
    assert.equal(bill({ coupon: offer({ type: "FIXED", config: { amount: 5000 } }) }).discount, 1000);
    assert.equal(bill({ coupon: offer({ config: { percent: 50, maxDiscount: 120 } }) }).discount, 120);
    assert.equal(bill({ shopper: silver, coupon: offer({ config: { percent: 50 } }) }, { stacking: { maxPercent: 20 } }).discount, 200);
  });
  it("an apology is outside the promotion limits", () => {
    const owed = voucher({ source: "RECOVERY", type: "FREE_DISH", config: { menuItemId: "a" } });
    const result = bill({ lines: [line("a", 300), line("b", 1000)], vouchers: [owed], coupon: offer({ config: { percent: 10 } }) }, { stacking: { maxPercent: 10 } });
    assert.deepEqual(result.benefits.map((b) => [b.kind, b.amount]), [["VOUCHER", 300], ["COUPON", 100]]);
  });
  it("points as money: a balance, a minimum and at most half the bill", () => {
    const redeem = { redeem: { pointValue: 1, minPoints: 100 } };
    assert.equal(bill({ points: 300, balance: 300 }, redeem).pointsUsed, 300);
    assert.equal(bill({ points: 900, balance: 900 }, redeem).pointsUsed, 500);
    assert.equal(bill({ points: 300, balance: 200 }, redeem).pointsUsed, 0);
    assert.equal(bill({ points: 50, balance: 200 }, redeem).pointsUsed, 0);
    assert.equal(bill({ points: 300, balance: 300 }).pointsUsed, 0, "off unless the owner gives points a value");
  });
  it("the parts always add up to the discount, to the last cent", () => {
    const result = bill({ lines: [line("a", 33.33, 3), line("b", 0.01), line("c", 777.77)], shopper: { ...silver, levelPercent: 7 }, happyHours: [happy({ id: "h", config: { percent: 13 } })], vouchers: [voucher({ config: { amount: 11.11 } })], points: 37, balance: 37 }, { redeem: { pointValue: 0.33 } });
    assert.equal(result.benefits.length, 4);
    assert.equal(Math.round(result.benefits.reduce((n, b) => n + b.amount, 0) * 100), Math.round(result.discount * 100));
  });
});

describe("settings and texts", () => {
  it("keeps today's rule until the owner changes it: 10 points for each order", () => {
    const { earn } = parseProgram(null);
    assert.deepEqual([earn.mode, pointsFor(100, earn), pointsFor(9_999_900, earn)], ["FLAT", 10, 10]);
  });
  it("one broken part does not lose the rest", () => {
    const saved = parseProgram({ earn: { mode: "SPEND", spendPer: -5 }, birthday: { enabled: true, points: 100 } });
    assert.deepEqual([saved.earn.mode, saved.birthday.points], ["FLAT", 100]);
  });
  it("names every kind of reward in each language", () => {
    for (const lang of ["en", "roman", "ur"] as const) {
      const say = (type: string, config = {}) => benefitWords(translator(lang), type, config, (n) => `Rs ${n}`);
      assert.match(say("PERCENT", { percent: 20 }), /20/);
      assert.match(say("FIXED", { amount: 250 }), /Rs 250/);
      for (const type of ["FREE_DISH", "FREE_DELIVERY", "BUY_X_GET_Y", "CUSTOM"]) assert.doesNotMatch(say(type), /[{}]|^$/);
    }
  });
});
