import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { can } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { roleAccess } from "@/lib/viewer";
import { changeComplaint, createComplaint, createComplaintSchema } from "@/services/cx/complaint.service";
import { identityCookieName, startCustomerSession } from "@/services/cx/identity.service";
import { screenReview } from "@/services/cx/review-complaint.service";
import { emailCustomers } from "@/services/delivery/customer-email.service";
import { readRules } from "@/services/delivery/config.service";
import { riderPayroll } from "@/services/delivery/payroll.service";
import { riderHome } from "@/services/delivery/rider-work.service";
import { getTracking, trackingAction, trackingActionInput } from "@/services/delivery/tracking.service";
import { createPublicDeliveryOrder, createPublicDeliveryOrderSchema } from "@/services/public-delivery.service";
import { deliveryWorld, north, type DeliveryWorld, type TestRider } from "./delivery-world";
import { one, removeWorlds } from "./loyalty-world";

let w: DeliveryWorld;
let other: DeliveryWorld;
let rider: TestRider;
let dish: string;
const AT = { houseNumber: "1", street: "Main", area: "Model Town", city: "Gujrat", point: north(1) };

before(async () => {
  w = await deliveryWorld("dlinks");
  other = await deliveryWorld("dlinks-b");
  rider = await w.rider("Link Rider");
  dish = await w.dish("Biryani", 1000);
});
after(() => removeWorlds([w.restaurantId, other.restaurantId]));

async function person(name: string) {
  const row = await prisma.customer.create({ data: { restaurantId: w.restaurantId, name, phone: `+92300${Math.floor(1e6 + Math.random() * 8e6)}`, email: `${randomUUID()}@example.invalid` } });
  const { token } = await startCustomerSession(w.restaurantId, { customerId: row.id, channel: "PHONE", contact: row.phone!, remember: true });
  return { ...row, phone: row.phone!, read: (cookie: string) => (cookie === identityCookieName(w.restaurantId) ? token : undefined) };
}
type Person = Awaited<ReturnType<typeof person>>;
async function buy(who: Person, extra: object = {}) {
  const { orderId } = await createPublicDeliveryOrder(w.slug, createPublicDeliveryOrderSchema.parse({ customerName: who.name, customerPhone: who.phone, customerEmail: who.email, ...AT, requestId: randomUUID(), items: [one(dish)], ...extra }), who.read);
  const delivery = await prisma.delivery.findUniqueOrThrow({ where: { orderId } });
  return { orderId, id: delivery.id };
}
async function complained(who: Person, category: string, description: string) {
  const c = await createComplaint(w.owner, createComplaintSchema.parse({ title: category, category, description, source: "DELIVERY", customerId: who.id, contactName: who.name }));
  await changeComplaint(w.owner, c.id, { version: c.version, action: "status", status: "RESOLVED", note: "SECRET-NOTE apologised" } as never);
}

describe("earlier complaints help the next delivery", () => {
  for (const [category, story, rider_, kitchen] of [
    ["Damaged packaging", "The bag was torn", /sealed packaging/, /seal/],
    ["Missing item", "The sauces were missing", /sauce and chosen add-on/, /sauce/],
    ["Cold food", "It was cold", /insulated/, /hot before/],
  ] as const) {
    test(category, async () => {
      const who = await person(`Guest ${category}`);
      await complained(who, category, story);
      const { id, orderId } = await buy(who);
      const seen = await w.details(id);
      assert.match(JSON.stringify(seen.care), rider_);
      const told = await prisma.staffAlert.findMany({ where: { restaurantId: w.restaurantId }, orderBy: { createdAt: "desc" }, take: 12 });
      assert.ok(told.some((a) => (a.audience as unknown as string[]).includes("MANAGEMENT")), "managers are told");
      assert.match(JSON.stringify(told), kitchen, "the kitchen is told what to do");

      await w.toDoor(rider, id);
      const [home, tracking] = [JSON.stringify(await riderHome(await rider.self())), JSON.stringify(await getTracking(orderId))];
      assert.match(home, rider_, "the rider sees the step to take");
      for (const page of [home, tracking]) assert.doesNotMatch(page, /SECRET-NOTE|was torn|were missing|It was cold|CMP-/);
      assert.doesNotMatch(tracking, /attention|complain(ed|t history)/i);
      await w.ride(rider, id, { action: "deliver", cashReceived: 1100 });
    });
  }
  test("a bad review after the delivery becomes a complaint with the right delivery and customer", async () => {
    const who = await person("Unhappy Guest");
    const { id, orderId } = await buy(who);
    await w.toDoor(rider, id);
    await w.ride(rider, id, { action: "deliver", cashReceived: 1100 });
    await trackingAction(orderId, trackingActionInput.parse({ action: "feedback", rating: 1, comment: "The food arrived cold and the packaging was damaged.", requestId: randomUUID() }), who.read).catch((e) => { if (!/request scope/.test(e.message)) throw e; });
    const review = await prisma.review.findFirstOrThrow({ where: { orderId } });
    await screenReview(review.id);
    assert.equal(review.comment, "The food arrived cold and the packaging was damaged.");
    const [complaint] = await prisma.complaint.findMany({ where: { orderId } });
    assert.deepEqual([complaint?.deliveryId, complaint?.customerId], [id, who.id]);
    assert.ok(await prisma.staffAlert.count({ where: { restaurantId: w.restaurantId, OR: [{ complaintId: complaint.id }, { href: { contains: complaint.id } }] } }), "management is told");
  });
});

describe("rewards", () => {
  test("Gold free delivery: 150 becomes 0, the fee stays on record and the rider earns the same", async () => {
    await w.configure({}, {});
    await prisma.deliverySettings.update({ where: { restaurantId: w.restaurantId }, data: { defaultFee: 150 } });
    const gold = await prisma.membershipLevel.create({ data: { restaurantId: w.restaurantId, name: "Gold", rank: 90, minSpend: 9_999_999 } });
    const offer = (code: string, data: object) => prisma.loyaltyOffer.create({ data: { restaurantId: w.restaurantId, kind: "COUPON", name: code, code, type: "FREE_DELIVERY", config: {}, ...data } as never });
    await offer("GOLDFREE", { levelIds: [gold.id], channels: ["DELIVERY"] });
    const who = await person("Gold Guest");
    await w.buy(who.id, 100);
    await assert.rejects(buy(who, { couponCode: "GOLDFREE" }), /membership level/);
    await prisma.membership.update({ where: { customerId: who.id }, data: { levelId: gold.id, levelLocked: true, levelUntil: new Date(Date.now() + 86_400_000) } });
    const points = await w.points(who.id);
    const { id, orderId } = await buy(who, { couponCode: "GOLDFREE" });
    const d = await w.read(id);
    const benefits = await prisma.orderBenefit.findMany({ where: { orderId } });
    assert.deepEqual([Number(d.order.deliveryFee), Number(d.order.totalAmount), Number(d.job!.originalFee)], [0, 1000, 150]);
    assert.deepEqual(benefits.map((b) => [Number(b.amount), Number(b.delivery)]), [[0, 150]]);
    await w.toDoor(rider, id);
    await w.ride(rider, id, { action: "deliver", cashReceived: 1000 });
    const earned = await prisma.riderEarning.findMany({ where: { deliveryId: id } });
    assert.deepEqual(earned.map((e) => Number(e.amount)), [100]);
    assert.equal(await w.points(who.id), points + 10, "points once for delivery and payment together");
  });
});

describe("staff, pay and messages", () => {
  test("each role has exactly the delivery rights it needs", () => {
    const rights = (role: Parameters<typeof roleAccess>[0]) => ["delivery.manage", "delivery.approve", "delivery.settle"].map((p) => can({ ...roleAccess(role) } as never, p as never));
    assert.deepEqual(rights("OWNER"), [true, true, true]);
    assert.deepEqual(rights("MANAGER"), [true, true, true]);
    assert.deepEqual(rights("RIDER"), [false, false, false]);
    assert.deepEqual(rights("KITCHEN"), [false, false, false]);
    assert.equal(rights("CASHIER")[1], false, "a cashier does not approve");
  });
  test("a new rider is off duty until the first shift", async () => {
    const fresh = await w.rider("Not Started", {}, "OFFLINE");
    const { addRider, newRiderInput } = await import("@/services/delivery/riders.service");
    const { id } = await addRider(w.owner, newRiderInput.parse({ name: "Second Not Started", phone: `+92301${Math.floor(1e6 + Math.random() * 8e6)}`, pin: "482913" }));
    const saved = await prisma.riderProfile.findMany({ where: { riderId: { in: [fresh.id, id] } }, select: { status: true } });
    assert.deepEqual(saved.map((r) => r.status), ["OFFLINE", "OFFLINE"]);
  });
  test("a rider and another restaurant cannot act on this delivery", async () => {
    const id = await w.order(500);
    const asRider = { ...rider.viewer, ...roleAccess("RIDER") } as never;
    for (const action of [{ action: "approve" }, { action: "cancel", reason: "No reason" }, { action: "assign", riderId: rider.id }]) await assert.rejects(w.staff(id, action, asRider), /role/);
    await assert.rejects(other.staff(id, { action: "ready" }));
    await assert.rejects(other.details(id));
  });
  test("delivery pay goes to payroll or to a settlement, never both", async () => {
    await w.configure({ money: { earningsPaidBy: "PAYROLL" } });
    const paid = await w.rider("Payroll Rider");
    const id = await w.order(700);
    await w.toDoor(paid, id);
    await w.ride(paid, id, { action: "deliver", cashReceived: 1000 });
    assert.equal((await riderPayroll(w.restaurantId, new Date(Date.now() - 60_000))).get(paid.userId)!.earnings, 100);
    const { openFigures } = await import("@/services/delivery/settlement.service");
    assert.equal((await openFigures(prisma, w.restaurantId, paid.id)).earnings, 0);
    await w.configure();
  });
  test("a customer gets one email when food leaves and one when it arrives, only if switched on", async () => {
    const who = await person("Mail Guest");
    const { id } = await buy(who);
    await w.toDoor(rider, id);
    const told = async () => (await prisma.deliveryEvent.findMany({ where: { deliveryId: id, kind: "EMAILED" }, orderBy: { createdAt: "asc" } })).map((e) => e.message);
    await emailCustomers(w.restaurantId, await readRules(w.restaurantId));
    assert.deepEqual(await told(), []);
    await w.configure({ customer: { emails: true } });
    const rules = await readRules(w.restaurantId);
    await emailCustomers(w.restaurantId, rules);
    await emailCustomers(w.restaurantId, rules);
    await w.ride(rider, id, { action: "deliver", cashReceived: 1100 });
    await emailCustomers(w.restaurantId, rules);
    assert.deepEqual(await told(), ["Email: on the way", "Email: delivered"]);
  });
});
