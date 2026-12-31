import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { prisma } from "@/lib/prisma";
import { heldOrders } from "@/services/delivery/kitchen-gate";
import { getLiveMap } from "@/services/delivery/board.service";
import { quoteCart, cartQuoteInput, slotsFor, saveAddress, addressInput, listAddresses } from "@/services/delivery/checkout.service";
import { runDeliveryChores } from "@/services/delivery/chores.service";
import { saveZone, zoneInput } from "@/services/delivery/config.service";
import { renewCode, saveProof } from "@/services/delivery/confirm.service";
import { expireOffers, setStops, suggestRiders } from "@/services/delivery/dispatch.service";
import { positionInput, recordPosition } from "@/services/delivery/location.service";
import { riderHome } from "@/services/delivery/rider-work.service";
import { shiftEnded, assertShiftMayEnd } from "@/services/delivery/rider-status.service";
import { changeRider, riderChangeInput } from "@/services/delivery/riders.service";
import { getTracking, trackingAction, trackingActionInput } from "@/services/delivery/tracking.service";
import { createPublicDeliveryOrder, createPublicDeliveryOrderSchema, findOwnDelivery } from "@/services/public-delivery.service";
import { deliveryWorld, north, PICKUP, type DeliveryWorld, type TestRider } from "./delivery-world";
import { one, removeWorlds } from "./loyalty-world";

let w: DeliveryWorld;
let b: DeliveryWorld;
let near: TestRider;
let far: TestRider;
let dish: string;
const nobody = () => undefined;
const refuses = (work: Promise<unknown>, pattern: RegExp) => assert.rejects(work, (error: Error) => { assert.match(error.message, pattern); return true; });
const onShift = (r: TestRider) => prisma.staffShift.create({ data: { restaurantId: w.restaurantId, userId: r.userId, clockInAt: new Date() } });
const at = async (r: TestRider, km: number) => recordPosition(await r.self(), positionInput.parse({ ...north(km), accuracy: 10, at: Date.now() }));

before(async () => {
  w = await deliveryWorld("dflow", { confirm: { code: true } });
  b = await deliveryWorld("dflow-b");
  dish = await w.dish("Burger", 1000);
  near = await w.rider("Near", { maxActive: 2 });
  far = await w.rider("Far", { maxActive: 2 });
});
after(() => removeWorlds([w.restaurantId, b.restaurantId]));

describe("choosing a rider", () => {
  test("the nearest rider with room is suggested, with the reason", async () => {
    await onShift(near);
    await onShift(far);
    await at(near, 0.5);
    await at(far, 1.2);
    const id = await w.order(500);
    const ranked = await suggestRiders(w.restaurantId, id);
    assert.equal(ranked.ranked[0].name, "Near");
    assert.ok(ranked.ranked[0].why.length > 5);
    const others = await Promise.all([1, 2].map(() => w.order(500)));
    for (const o of others) { await w.staff(o, { action: "assign", riderId: near.id }); await w.ride(near, o, { action: "accept" }); }
    assert.equal((await suggestRiders(w.restaurantId, id)).ranked[0].name, "Far", "a full rider is passed over");
    for (const o of others) await w.staff(o, { action: "cancel", reason: "Test over" });
    await w.staff(id, { action: "cancel", reason: "Test over" });
  });
  test("two dispatchers cannot both assign, and a late answer is refused", async () => {
    const id = await w.order(500);
    const tries = await Promise.allSettled([near, far].map((r) => w.staff(id, { action: "assign", riderId: r.id, seenRiderId: null })));
    assert.equal(tries.filter((t) => t.status === "fulfilled").length, 1);
    const winner = (await w.read(id)).riderId === near.id ? near : far;
    await prisma.deliveryAssignment.updateMany({ where: { deliveryId: id }, data: { respondBy: new Date(Date.now() - 1000) } });
    await refuses(w.ride(winner, id, { action: "accept" }), /./);
    await expireOffers(w.restaurantId);
    assert.equal((await w.read(id)).riderId, null);
    await w.staff(id, { action: "assign", riderId: far.id });
    await w.ride(far, id, { action: "reject", reason: "Flat tyre" });
    const d = await w.read(id);
    assert.equal(d.riderId, null);
    assert.ok(d.assignments.some((a) => a.status === "REJECTED"));
    await refuses(w.ride(far, id, { action: "pickup" }), /./);
    await w.staff(id, { action: "cancel", reason: "Test over" });
  });
});

describe("a delivery from kitchen to door", () => {
  let id: string;
  test("steps cannot be skipped and the kitchen and rider move at the same time", async () => {
    id = await w.order(1000);
    await w.staff(id, { action: "assign", riderId: near.id });
    await w.ride(near, id, { action: "accept" });
    await refuses(w.ride(near, id, { action: "pickup" }), /./);
    await refuses(w.ride(near, id, { action: "arriving" }), /./);
    await w.cook(id);
    const d = await w.details(id);
    assert.deepEqual([d.kitchen !== "", d.riderStep], [true, "ACCEPTED"]);
    assert.equal((await getTracking((await w.read(id)).orderId)).position, null, "no position before the food leaves");
    for (const action of ["atRestaurant", "pickup", "depart"]) await w.ride(near, id, { action });
  });
  test("the customer sees the rider, never the staff's or another customer's data", async () => {
    await at(near, 0.7);
    const { orderId } = await w.read(id);
    const t = await getTracking(orderId);
    assert.equal(t.rider?.name, "Near");
    assert.ok(t.position && Math.abs(t.position.lat - north(0.7).lat) < 1e-4);
    assert.match(t.code!.code!, /^\d{6}$/);
    assert.ok(t.eta);
    await assert.rejects(getTracking((await w.read(id)).order.orderNumber), /not found/i);
    const second = await w.order(700, { point: north(4), customerName: "Hidden Person", deliveryAddress: "Secret Street 9" });
    await w.toDoor(near, second);
    await setStops(w.restaurantId, near.id, [id, second]);
    const other = await getTracking((await w.read(second)).orderId);
    assert.equal(other.position, null);
    assert.equal(other.otherStopFirst, true);
    assert.doesNotMatch(JSON.stringify(await getTracking(orderId)), /Hidden|Secret/);
    await w.staff(second, { action: "deliver", override: "Customer has no phone", cashReceived: 860 });
  });
  test("the code: wrong, from another order, used, and never stored or shown to the rider", async () => {
    const { orderId } = await w.read(id);
    const code = (await getTracking(orderId)).code!.code!;
    const row = await prisma.deliveryCode.findUniqueOrThrow({ where: { deliveryId: id } });
    assert.doesNotMatch(JSON.stringify(row), new RegExp(code));
    assert.doesNotMatch(JSON.stringify(await riderHome(await near.self())), new RegExp(code));
    await refuses(w.ride(near, id, { action: "deliver", cashReceived: 1100 }), /./);
    const wrong = code === "123456" ? "654321" : "123456";
    await refuses(w.ride(near, id, { action: "deliver", cashReceived: 1100, code: wrong }), /./);
    assert.equal((await prisma.deliveryCode.findUniqueOrThrow({ where: { deliveryId: id } })).attempts, 1);
    await w.ride(near, id, { action: "deliver", cashReceived: 1100, code });
    await refuses(w.ride(near, id, { action: "deliver", cashReceived: 1100, code }), /./);
    const after = await getTracking(orderId);
    assert.deepEqual([after.delivered, after.position, after.rider, after.code], [true, null, null, null]);
    assert.deepEqual(after.steps.map((s) => s.done), Array(8).fill(true));
  });
  test("feedback counts once and a report reaches the complaint desk", async () => {
    const { orderId } = await w.read(id);
    const requestId = randomUUID();
    for (const rating of [2, 4]) await prisma.$transaction(async () => {}).then(() => trackingAction(orderId, trackingActionInput.parse({ action: "feedback", rating, comment: "ok", requestId }), nobody)).catch((e) => { if (!/outside a request scope/.test(e.message)) throw e; });
    const reviews = await prisma.review.findMany({ where: { orderId } });
    assert.deepEqual(reviews.map((r) => r.rating), [4]);
    const report = { action: "report" as const, category: "Missing item", description: "The sauce was missing", requestId };
    const [x, y] = [await trackingAction(orderId, trackingActionInput.parse(report), nobody), await trackingAction(orderId, trackingActionInput.parse(report), nobody)] as { reference: string }[];
    assert.equal(x.reference, y.reference);
    const complaint = await prisma.complaint.findFirstOrThrow({ where: { deliveryId: id } });
    assert.deepEqual([complaint.source, complaint.orderId], ["DELIVERY", orderId]);
  });
  test("too many wrong codes lock it until a new one is made", async () => {
    const o = await w.order(600);
    await w.toDoor(far, o);
    for (let i = 0; i < 6; i++) await w.ride(far, o, { action: "deliver", cashReceived: 700, code: "000000" }).catch(() => {});
    const { orderId } = await w.read(o);
    const { settings } = await (await import("@/services/delivery/config.service")).readRules(w.restaurantId);
    await renewCode(o, settings).catch(() => {});
    const code = (await getTracking(orderId)).code?.code;
    assert.ok(code);
    await prisma.deliveryCode.update({ where: { deliveryId: o }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await refuses(w.ride(far, o, { action: "deliver", cashReceived: 700, code }), /./);
    await w.staff(o, { action: "deliver", override: "Checked by phone", cashReceived: 700 });
    assert.ok((await w.read(o)).events.some((e) => /Checked by phone/.test(e.reason ?? "")));
  });
});

describe("when it goes wrong", () => {
  test("failed, sent again with another rider, returned, closed with wastage", async () => {
    const id = await w.order(800);
    await w.toDoor(near, id);
    await w.ride(near, id, { action: "fail", why: "CUSTOMER_UNAVAILABLE", note: "Rang twice" });
    assert.equal((await w.read(id)).job!.leg, "FAILED");
    await w.staff(id, { action: "redeliver", riderId: far.id, reason: "Customer is back" });
    const again = (await w.read(id)).job!;
    assert.notEqual(again.leg, "FAILED");
    if (again.riderStep === "OFFERED") await w.ride(far, id, { action: "accept" });
    if (again.leg === "WAITING") await w.ride(far, id, { action: "pickup" });
    await w.ride(far, id, { action: "depart" });
    await w.ride(far, id, { action: "fail", why: "REFUSED" });
    await w.ride(far, id, { action: "return" });
    await w.ride(far, id, { action: "returned" });
    await w.staff(id, { action: "close", reason: "Food is cold", wastage: true });
    const d = await w.read(id);
    assert.ok(d.job!.closedAt);
    assert.equal(d.order.payments.length, 0);
    await refuses(w.staff(id, { action: "close", reason: "Again please" }), /./);
  });
  test("a rider with open deliveries cannot end the shift or be switched off, and leaves no shared position", async () => {
    const id = await w.order(500);
    await w.toDoor(near, id);
    await refuses(assertShiftMayEnd(near.userId), /./);
    await refuses(changeRider(w.owner, near.id, riderChangeInput.parse({ action: "deactivate" })), /./);
    await w.staff(id, { action: "deliver", override: "Known customer", cashReceived: 600 });
    await assertShiftMayEnd(near.userId);
    await at(near, 0.2);
    await shiftEnded(near.userId);
    assert.equal(await prisma.riderLocation.count({ where: { riderId: near.id } }), 0);
    assert.equal((await prisma.riderProfile.findUniqueOrThrow({ where: { riderId: near.id } })).status, "OFFLINE");
  });
});

describe("one restaurant cannot touch another", () => {
  test("orders, riders, map and proof", async () => {
    const id = await w.order(500);
    await assert.rejects(b.staff(id, { action: "note", note: "Hello there" }));
    await assert.rejects(b.details(id));
    await assert.rejects(b.staff(await b.order(500), { action: "assign", riderId: far.id }));
    assert.equal((await getLiveMap(b.restaurantId)).riders.length, 0);
    await assert.rejects(w.ride(near, id, { action: "accept" }), "not this rider's order");
    await assert.rejects(saveProof({ restaurantId: w.restaurantId, deliveryId: id, kind: "PHOTO", content: Buffer.from("<script>"), by: "x" }));
    await w.staff(id, { action: "cancel", reason: "Test over" });
  });
});

describe("zones, prices and times", () => {
  const quote = (point: unknown, extra: Record<string, unknown> = {}) => quoteCart(w.slug, cartQuoteInput.parse({ items: [one(dish)], point, area: "Model Town", ...extra }), nobody);
  const place = (extra: Record<string, unknown> = {}) => createPublicDeliveryOrderSchema.parse({ customerName: "Sana", customerPhone: "03001234567", houseNumber: "1", street: "Main", area: "Model Town", city: "Gujrat", point: north(3), items: [one(dish)], requestId: randomUUID(), ...extra });
  test("the quote, the order and the bill agree, and a price from the browser is ignored", async () => {
    const q = await quote(north(3));
    assert.deepEqual([q.ok, q.deliveryFee, q.totalAmount], [true, 130, 1130]);
    await refuses(createPublicDeliveryOrder(w.slug, place({ expectedTotal: 1030 }), nobody), /./);
    const input = { ...place({ expectedTotal: 1130 }), deliveryFee: 0 };
    const made = await Promise.all([1, 2].map(() => createPublicDeliveryOrder(w.slug, input, nobody)));
    const orderId = made[0].orderId;
    assert.equal(made[1].orderId, orderId, "a double tap is one order");
    assert.equal(Number((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).totalAmount), 1130);
    const { orderNumber } = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    await assert.rejects(findOwnDelivery(w.slug, { number: orderNumber, phone: "03009999999" }));
    assert.match((await findOwnDelivery(w.slug, { number: orderNumber, phone: "0300 1234567" })).trackingPath, new RegExp(orderId));
  });
  test("zones decide the price, the minimum and where the kitchen delivers", async () => {
    await saveZone(w.owner, zoneInput.parse({ name: "Inner", kind: "RADIUS", center: PICKUP, radiusKm: 2, baseFee: 50, minOrder: 1500, freeAbove: 3000, priority: 5 }));
    const q = await quote(north(1.5));
    assert.equal(q.zone, "Inner");
    assert.equal(q.ok, false);
    assert.equal(q.deliveryFee, 50);
    assert.equal((await quote(north(1.5), { items: [one(dish, 3)] })).deliveryFee, 0);
    const outside = await quote(north(4));
    assert.ok(outside.codes.includes("OUTSIDE"));
    await assert.rejects(createPublicDeliveryOrder(w.slug, place({ point: north(4) }), nobody));
    assert.throws(() => zoneInput.parse({ name: "Bow", kind: "POLYGON", baseFee: 1, polygon: [[0, 0], [1, 1], [0, 1], [1, 0]] }));
    await prisma.deliveryZone.deleteMany({ where: { restaurantId: w.restaurantId } });
  });
  test("a scheduled order waits, takes its slot and enters the kitchen on time", async () => {
    await w.configure({ schedule: { enabled: true, leadMinutes: 60, slotMinutes: 30, perSlot: 1 } });
    const { days } = await slotsFor(w.slug);
    const free = days.flatMap((d) => d.slots).filter((s) => !s.full);
    const slot = free[2].from;
    const scheduledFor = new Date(slot).toISOString();
    const made = await createPublicDeliveryOrder(w.slug, place({ scheduledFor }), nobody);
    await refuses(createPublicDeliveryOrder(w.slug, place({ scheduledFor }), nobody), /./);
    assert.ok((await heldOrders(w.restaurantId)).has(made.orderId));
    const d = await prisma.delivery.findFirstOrThrow({ where: { orderId: made.orderId }, include: { job: true } });
    await w.staff(d.id, { action: "approve" });
    await prisma.deliveryJob.update({ where: { deliveryId: d.id }, data: { releaseAt: new Date(Date.now() - 1000) } });
    await Promise.all([runDeliveryChores(w.restaurantId), runDeliveryChores(w.restaurantId)]);
    assert.ok((await prisma.deliveryJob.findUniqueOrThrow({ where: { deliveryId: d.id } })).releasedAt);
    assert.equal((await heldOrders(w.restaurantId)).size, 0);
    await w.configure();
  });
  test("saved addresses need a proven customer", async () => {
    await assert.rejects(listAddresses(w.slug, nobody), /Confirm/);
    await assert.rejects(saveAddress(w.slug, addressInput.parse({ houseNumber: "1", street: "Main", area: "Town", city: "Gujrat" }), nobody));
  });
});
