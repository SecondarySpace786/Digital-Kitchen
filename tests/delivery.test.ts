import test from "node:test";
import assert from "node:assert/strict";
import { rankRiders, type Candidate, type JobNeeds } from "../lib/delivery/assignment";
import { insidePolygon, nearestOrder, polygonProblem, straightKm, type Pair } from "../lib/delivery/geo";
import { cashAtDoor, earningFor, settle, type PayRule } from "../lib/delivery/money";
import { distanceFee, findZone, quoteDelivery, type FeeRule, type QuoteInput, type QuoteRules, type Zone } from "../lib/delivery/pricing";
import { deliverySettingsSchema, isOpenAt, parseDeliverySettings } from "../lib/delivery/settings";
import { canMoveLeg, legacyStatus, legOfLegacy, stageOf, workingStatus, type Leg } from "../lib/delivery/stages";
import { etaWindow, minutesLeft, planBackwards, slotsOfDay } from "../lib/delivery/timing";

const RULE: FeeRule = { baseFee: 100, includedKm: 2, perKm: 30, minFee: null, maxFee: null, freeAbove: null };
const PICKUP = { lat: 32.5731, lng: 74.0789 };
const north = (km: number) => ({ lat: PICKUP.lat + km / 111.195, lng: PICKUP.lng });

const zone = (over: Partial<Zone> = {}): Zone => ({
  id: "z1", name: "City", kind: "RADIUS", isActive: true, priority: 0, center: null, radiusKm: 5, polygon: [], localities: [],
  minOrder: 0, maxKm: null, paymentMethods: [], hours: null, minMinutes: null, maxMinutes: null, ...RULE, ...over,
});

test("the delivery fee grows with each kilometre after the included distance", () => {
  for (const [km, fee] of [[1, 100], [2, 100], [3, 130], [5, 190], [10, 340]]) assert.equal(distanceFee(RULE, km), fee, `${km} km`);
});

test("fractions of a kilometre are charged exactly and the fee is rounded up as configured", () => {
  assert.equal(distanceFee(RULE, 2.4), 112);
  assert.equal(distanceFee(RULE, 3.33), 140);
  assert.equal(distanceFee(RULE, 3.33, 5), 140);
  assert.equal(distanceFee(RULE, 3.4, 5), 145);
  assert.equal(distanceFee(RULE, 3.4, 50), 150);
  assert.equal(distanceFee({ ...RULE, minFee: 120, maxFee: 300 }, 1), 120);
  assert.equal(distanceFee({ ...RULE, minFee: 120, maxFee: 300 }, 40), 300);
  assert.equal(distanceFee(RULE, null), 100, "an unknown distance charges the base fee");
});

test("a zone's edge belongs to the zone, and a point beyond it does not", () => {
  const square: Pair[] = [[0, 10], [0, 20], [10, 20], [10, 10]];
  assert.equal(insidePolygon({ lat: 5, lng: 15 }, square), true);
  assert.equal(insidePolygon({ lat: 0, lng: 15 }, square), true, "edge");
  assert.equal(insidePolygon({ lat: 10, lng: 20 }, square), true, "corner");
  assert.equal(insidePolygon({ lat: 10.001, lng: 15 }, square), false);
  assert.equal(findZone([zone()], { point: north(5), area: "" }, PICKUP)?.id, "z1");
  assert.equal(findZone([zone()], { point: north(5.05), area: "" }, PICKUP), null);
});

test("impossible zone shapes are refused", () => {
  assert.match(polygonProblem([[1, 1], [2, 2]])!, /three/);
  assert.match(polygonProblem([[1, 1], [2, 2], [1, 2], [2, 1]])!, /cross/);
  assert.match(polygonProblem([[1, 1], [2, 200], [1, 2]])!, /invalid/);
  assert.match(polygonProblem([[1, 1], [1, 1], [1, 2], [2, 2]])!, /same place/);
  assert.equal(polygonProblem([[32.5, 74], [32.5, 74.1], [32.6, 74.1], [32.6, 74]]), null);
});

test("where zones overlap the priority decides, then the smaller zone; switched-off zones never match", () => {
  const [wide, near] = [zone({ id: "wide", name: "Wide", radiusKm: 10 }), zone({ id: "near", name: "Near", radiusKm: 3 })];
  const place = { point: north(1), area: "" };
  assert.equal(findZone([wide, near], place, PICKUP)?.id, "near");
  assert.equal(findZone([{ ...wide, priority: 5 }, near], place, PICKUP)?.id, "wide");
  assert.equal(findZone([{ ...near, isActive: false }], place, PICKUP), null);
  assert.equal(findZone([zone({ kind: "AREA", localities: ["Model Town"] })], { point: null, area: "  model  TOWN " }, PICKUP)?.id, "z1");
});

const rules = (over: Partial<QuoteRules> = {}, settings: object = {}): QuoteRules => ({
  enabled: true, pickup: PICKUP, zones: [zone()], settings: deliverySettingsSchema.parse(settings), money: (v) => `PKR ${v}`,
  standard: { ...RULE, minOrder: 0, methods: ["CASH", "CARD"], areaFees: [] }, ...over,
});
const ask = (over: Partial<QuoteInput> = {}): QuoteInput => ({ place: { point: north(3), area: "City" }, subtotal: 1000, at: { day: 1, minute: 900 }, distance: { km: 3, source: "ESTIMATED" }, ...over });
const codes = (input: QuoteInput, r: QuoteRules) => quoteDelivery(input, r).problems.map((p) => p.code);

test("a quote refuses every address and order the restaurant cannot serve", () => {
  assert.deepEqual(codes(ask(), rules()), []);
  assert.deepEqual(codes(ask({ place: { point: north(9), area: "" } }), rules()), ["OUTSIDE"]);
  assert.deepEqual(codes(ask({ place: { point: null, area: "" } }), rules()), ["PIN_NEEDED"]);
  assert.deepEqual(codes(ask(), rules({ zones: [zone({ minOrder: 1500 })] })), ["MIN_ORDER"]);
  assert.deepEqual(codes(ask(), rules({ zones: [zone({ maxKm: 2 })] })), ["TOO_FAR"]);
  assert.deepEqual(codes(ask(), rules({ zones: [zone({ hours: { days: [2], from: "10:00", to: "22:00" } })] })), ["CLOSED"]);
  assert.deepEqual(codes(ask(), rules({ enabled: false })), ["DISABLED"]);
  assert.deepEqual(codes(ask({ payment: "CASH" }), rules({ zones: [zone({ paymentMethods: ["CARD"] })] })), ["PAYMENT"]);
  assert.deepEqual(codes(ask({ payment: "CASH", total: 9000 }), rules({}, { cod: { max: 5000 } })), ["COD_LIMIT"]);
  assert.deepEqual(codes(ask({ payment: "CASH" }), rules({}, { cod: { enabled: false } })), ["PAYMENT"]);
  assert.deepEqual(codes(ask({ place: { point: null, area: "" }, distance: null }), rules({ zones: [] })), [], "without zones the standard fee applies everywhere");
});

test("a free delivery keeps the original fee on record", () => {
  const quote = quoteDelivery(ask({ subtotal: 3000 }), rules({ zones: [zone({ freeAbove: 2500 })] }));
  assert.deepEqual([quote.originalFee, quote.fee], [130, 0]);
  assert.match(quote.freeReason!, /2500/);
});

test("opening hours may run past midnight", () => {
  const late = { days: [5], from: "18:00", to: "02:00" };
  assert.equal(isOpenAt(late, { day: 5, minute: 1435 }), true);
  assert.equal(isOpenAt(late, { day: 6, minute: 60 }), true, "Friday's shift continues on Saturday");
  assert.equal(isOpenAt(late, { day: 6, minute: 1435 }), false);
  assert.equal(isOpenAt(late, { day: 5, minute: 60 }), false);
});

test("one unreadable setting does not reset the others", () => {
  const read = parseDeliverySettings({ maxKm: 12, cod: { min: "x" }, gps: { keepDays: 3 } });
  assert.equal(read.maxKm, 12);
  assert.equal(read.gps.keepDays, 3);
  assert.equal(read.cod.enabled, true);
});

const rider = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  id, name: `Rider ${id}`, isActive: true, status: "AVAILABLE", onShift: true, activeJobs: 0, maxActive: 3, pickupKm: 1, positionAge: "FRESH",
  zoneIds: [], vehicle: "Motorcycle", cashHeld: 0, cashLimit: null, deliveriesToday: 0, refused: false, sameWay: false, ...over,
});
const needs = (over: Partial<JobNeeds> = {}): JobNeeds => ({ zoneId: "z1", tripKm: 3, cash: 0, needsShift: true, maxPickupKm: null, ...over });

test("the closest eligible rider is recommended, with every exclusion explained", () => {
  const A = rider("A", { pickupKm: 1.2 });
  const B = rider("B", { pickupKm: 0.5 });
  const C = rider("C", { pickupKm: 0.1, activeJobs: 3 });
  const best = (riders: Candidate[], n = needs()) => rankRiders(riders, n).best?.id ?? null;
  assert.equal(best([A, B, C]), "B");
  assert.match(rankRiders([A, B, C], needs()).best!.why, /500 m/);
  assert.match(rankRiders([A, B, C], needs()).excluded[0].why, /3 of 3/);
  for (const change of [
    { status: "OFFLINE" }, { status: "ON_BREAK" }, { status: "UNAVAILABLE" }, { isActive: false }, { accountOff: true }, { onShift: false },
    { pickupKm: null, positionAge: "NONE" as const }, { pickupKm: null, positionAge: "STALE" as const }, { zoneIds: ["other"] }, { refused: true },
  ]) assert.equal(best([A, { ...B, ...change }, C]), "A", JSON.stringify(change));
  assert.equal(best([A, { ...B, cashHeld: 9000, cashLimit: 10000 }], needs({ cash: 2000 })), "A");
  assert.equal(best([A, { ...B, vehicle: "Bicycle" }], needs({ tripKm: 8 })), "A");
  assert.equal(best([C]), null);
  assert.match(rankRiders([C], needs()).message, /No rider can take this order now.*Rider C/);
  assert.match(rankRiders([], needs()).message, /no riders yet/);
});

test("work is shared fairly between riders who are equally close", () => {
  const ranked = rankRiders([rider("A", { deliveriesToday: 9 }), rider("B", { deliveriesToday: 2 })], needs());
  assert.equal(ranked.best!.id, "B");
  assert.equal(rankRiders([rider("A", { activeJobs: 1, sameWay: true, pickupKm: 0.2 }), rider("B", { pickupKm: 1.2 })], needs()).best!.id, "A");
});

test("kitchen and rider states stay separate", () => {
  const base = { leg: "WAITING" as Leg, riderStep: "ACCEPTED" as const };
  assert.equal(stageOf({ ...base, order: "PREPARING" }), "RIDER_ACCEPTED");
  assert.equal(stageOf({ ...base, order: "READY" }), "RIDER_ACCEPTED");
  assert.equal(stageOf({ order: "PENDING_APPROVAL", leg: "WAITING", riderStep: "NONE" }), "AWAITING_APPROVAL");
  assert.equal(stageOf({ order: "PENDING_APPROVAL", leg: "WAITING", riderStep: "NONE", awaitingPayment: true }), "RECEIVED");
  assert.equal(stageOf({ order: "APPROVED", leg: "WAITING", riderStep: "NONE", held: true }), "SCHEDULED");
  assert.equal(stageOf({ order: "READY", leg: "WAITING", riderStep: "NONE", searching: true }), "AWAITING_RIDER");
  assert.equal(stageOf({ order: "CANCELLED", leg: "WAITING", riderStep: "NONE" }), "CANCELLED");
});

test("only possible movements are allowed", () => {
  assert.equal(canMoveLeg("WAITING", "DELIVERED"), false);
  assert.equal(canMoveLeg("WAITING", "ON_THE_WAY"), false);
  assert.equal(canMoveLeg("ON_THE_WAY", "DELIVERED"), true);
  assert.equal(canMoveLeg("DELIVERED", "WAITING"), false);
  assert.equal(canMoveLeg("DELIVERED", "FAILED"), false);
  assert.equal(canMoveLeg("RETURNED", "WAITING"), true);
  assert.equal(canMoveLeg("CANCELLED", "WAITING"), false);
});

test("the older status mirrors the new states and back", () => {
  for (const status of ["DELIVERED", "PICKED_UP", "ON_THE_WAY", "ASSIGNED", "FAILED", "CANCELLED"] as const) {
    assert.equal(legacyStatus({ order: status === "CANCELLED" ? "CANCELLED" : "READY", ...legOfLegacy(status) }), status);
  }
  assert.equal(legacyStatus({ order: "PREPARING", leg: "WAITING", riderStep: "NONE" }), "PREPARING");
});

test("a rider's status follows their work but never cancels a break", () => {
  const job = (leg: Leg, riderStep = "ACCEPTED" as const) => ({ leg, riderStep });
  assert.equal(workingStatus("AVAILABLE", [], 3), "AVAILABLE");
  assert.equal(workingStatus("OFFLINE", [], 3), "OFFLINE");
  assert.equal(workingStatus("ON_BREAK", [], 3), "ON_BREAK");
  assert.equal(workingStatus("AVAILABLE", [job("WAITING")], 3), "PICKING_UP");
  assert.equal(workingStatus("PICKING_UP", [job("ON_THE_WAY"), job("WAITING")], 3), "OUT_FOR_DELIVERY");
  assert.equal(workingStatus("OUT_FOR_DELIVERY", [job("RETURNING")], 3), "RETURNING");
});

test("arrival times are honest ranges that move when the order is late", () => {
  const now = new Date("2026-01-10T18:58:00Z");
  const facts = { now, stage: "PREPARING" as const, prepMinutes: 20, startedAt: new Date("2026-01-10T18:48:00Z"), kitchenQueue: 0, travelMinutes: 15, toPickupMinutes: null, remainingMinutes: null, stopsBefore: 0 };
  assert.equal(minutesLeft(facts, false), 10 + 3 + 15);
  assert.equal(minutesLeft({ ...facts, startedAt: new Date("2026-01-10T18:00:00Z") }, false), 5 + 3 + 15, "an overdue kitchen still waits for the rider");
  assert.equal(minutesLeft({ ...facts, stage: "OUT_FOR_DELIVERY", remainingMinutes: 6, stopsBefore: 1 }, true), 14);
  assert.equal(minutesLeft({ ...facts, stage: "DELIVERED" }, true), null);
  const window = etaWindow(now, 28);
  assert.ok(window.to.getTime() - window.from.getTime() >= 10 * 60_000);
  assert.ok(window.from >= now);
});

test("a scheduled order starts early enough for cooking and travel", () => {
  const plan = planBackwards(new Date("2026-01-10T20:00:00+05:00"), 30, 20);
  assert.equal(plan.dispatchAt.toISOString(), new Date("2026-01-10T19:40:00+05:00").toISOString());
  assert.equal(plan.kitchenAt.toISOString(), new Date("2026-01-10T19:10:00+05:00").toISOString());
});

test("slots respect opening hours, notice and capacity", () => {
  const dayStart = new Date("2026-01-10T00:00:00Z");
  const slots = slotsOfDay(dayStart, new Date("2026-01-11T00:00:00Z"), {
    now: new Date("2026-01-10T17:10:00Z"), leadMinutes: 60, slotMinutes: 30, perSlot: 2, hours: { days: [6], from: "11:00", to: "20:00" },
    local: (at) => ({ day: at.getUTCDay(), minute: at.getUTCHours() * 60 + at.getUTCMinutes() }), taken: (at) => (at.getUTCHours() === 19 && at.getUTCMinutes() === 0 ? 2 : 0),
  });
  assert.deepEqual(slots.map((s) => [s.from.toISOString().slice(11, 16), s.left]), [["18:30", 2], ["19:00", 0], ["19:30", 2]]);
});

test("cash at the door: change is never collected money", () => {
  assert.deepEqual(cashAtDoor(2750, 0, 3000), { due: 2750, change: 250, short: 0 });
  assert.deepEqual(cashAtDoor(3000, 1000, 2000), { due: 2000, change: 0, short: 0 });
  assert.equal(cashAtDoor(2000 - 200 + 150, 0, 2000).due, 1950);
  assert.equal(cashAtDoor(500, 0, 400).short, 100);
});

test("riders earn by the rule they agreed to, whatever the customer paid for delivery", () => {
  const rule = (over: Partial<PayRule>): PayRule => ({ payModel: "PER_DELIVERY", perDelivery: 100, perKm: 20, includedKm: 2, feePercent: 50, ...over });
  const trip = { km: 5, originalFee: 150 };
  assert.equal(earningFor(rule({}), trip) * 10, 1000);
  assert.equal(earningFor(rule({ payModel: "DISTANCE" }), trip), 160);
  assert.equal(earningFor(rule({ payModel: "PERCENT" }), trip), 75);
  assert.equal(earningFor(rule({ payModel: "HYBRID" }), trip), 235);
  assert.equal(earningFor(rule({ payModel: "SALARY" }), trip), 0);
});

test("a settlement keeps cash and pay apart unless a net settlement is chosen", () => {
  const facts = { opening: 2000, collected: 15000, submitted: 5000, adjustments: 0, earnings: 1000, tips: 0, bonuses: 200, deductions: 0, payEarnings: true };
  const gross = settle({ ...facts, mode: "GROSS" });
  assert.deepEqual([gross.cashDue, gross.earningsDue, gross.cashToHandIn, gross.earningsToPay, gross.kept], [12000, 1200, 12000, 1200, 0]);
  const net = settle({ ...facts, mode: "NET" });
  assert.deepEqual([net.cashDue, net.cashToHandIn, net.earningsToPay, net.kept], [12000, 10800, 0, 1200]);
  const small = settle({ ...facts, opening: 0, collected: 500, submitted: 0, mode: "NET" });
  assert.deepEqual([small.cashToHandIn, small.earningsToPay], [0, 700]);
  assert.equal(settle({ ...facts, mode: "GROSS", payEarnings: false }).earningsDue, 0, "salaries pay them instead");
});

test("the suggested order of stops always visits the closest next", () => {
  const stops = [{ id: "far", point: north(8) }, { id: "near", point: north(1) }, { id: "none", point: null }, { id: "mid", point: north(4) }];
  assert.deepEqual(nearestOrder(PICKUP, stops).map((s) => s.id), ["near", "mid", "far", "none"]);
  assert.ok(Math.abs(straightKm(PICKUP, north(8)) - 8) < 0.01);
});
