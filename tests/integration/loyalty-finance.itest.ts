import "./env";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { prisma } from "@/lib/prisma";
import type { ChangeEvent } from "@/lib/realtime/change-feed";
import { venueAudience } from "@/lib/realtime/guest-audience";
import { TOPICS } from "@/lib/realtime/topics";
import { createComplaint, createComplaintSchema } from "@/services/cx/complaint.service";
import { identityCookieName, startCustomerSession } from "@/services/cx/identity.service";
import { requestRecovery, requestRecoverySchema, reviewRecovery } from "@/services/cx/recovery.service";
import { createDeliveryOrder, createDeliveryOrderSchema } from "@/services/delivery.service";
import { ensureChart } from "@/services/finance/ledger.service";
import { reportsResource } from "@/services/finance/reports.service";
import { refundPayment } from "@/services/pos/sale.service";
import { customerFacts } from "@/services/campaigns/audience.service";
import { loyaltyWorld, one, removeWorlds, type LoyaltyWorld } from "./loyalty-world";

let w: LoyaltyWorld;
let other: LoyaltyWorld;
let cake: string;
type Row = (string | number)[];

before(async () => {
  process.env.AUTH_SECRET ||= "test-secret";
  w = await loyaltyWorld("lfinance", { taxRate: 10 });
  other = await loyaltyWorld("lfinance-other");
  await prisma.financeSettings.create({ data: { restaurantId: w.restaurantId, activatedAt: new Date(Date.now() - 60_000) } });
  await ensureChart(prisma, w.restaurantId);
  cake = await w.dish("Cake", 350);
});
after(() => removeWorlds([w.restaurantId, other.restaurantId]));

const report = async (name: string) => (await reportsResource.read(w.owner, new URLSearchParams({ report: name, period: "today" }))) as { columns: string[]; rows: Row[] };
const line = (rows: Row[], label: string) => rows.find((r) => r[0] === label)?.[1];

describe("an apology dessert", () => {
  let person: string;
  let recoveryId: string;
  const wallet = () => prisma.voucher.findMany({ where: { customerId: person } });

  test("reaches the right customer once", async () => {
    person = await w.customer("Unhappy");
    const complaint = await createComplaint(w.owner, createComplaintSchema.parse({ title: "Cold food", category: "Cold food", description: "It was cold.", customerId: person, contactName: "Unhappy" }));
    recoveryId = (await requestRecovery(w.owner, complaint.id, requestRecoverySchema.parse({ type: "COMPLIMENTARY_DESSERT", reason: "Apology", menuItemId: cake }))).id;
    assert.equal((await wallet()).length, 0, "nothing before approval");
    const reviews = await Promise.allSettled([reviewRecovery(w.owner, recoveryId, true, ""), reviewRecovery(w.owner, recoveryId, true, "")]);
    assert.equal(reviews.filter((r) => r.status === "fulfilled").length, 1);
    const [voucher, ...more] = await wallet();
    assert.equal(more.length, 0);
    assert.deepEqual([voucher.source, voucher.name, voucher.points], ["RECOVERY", "Complimentary Cake", 0]);
    assert.doesNotMatch(JSON.stringify(voucher), /cold|complaint/i, "the wallet never mentions the complaint");
  });

  test("is booked as recovery and not as a promotion", async () => {
    const [voucher] = await wallet();
    await prisma.loyaltyOffer.create({ data: { restaurantId: w.restaurantId, code: "TEN", name: "Ten", type: "PERCENT", config: { percent: 10 } } });
    await w.finish((await w.place(await w.customer("Promo"), [one(await w.dish("Plate", 1000))], { couponCode: "TEN" })).id);
    await w.finish((await w.place(person, [one(await w.dish("Bowl", 1000))], { voucherIds: [voucher.id] })).id);
    assert.equal((await prisma.serviceRecovery.findUniqueOrThrow({ where: { id: recoveryId } })).status, "COMPLETED");

    const closing = (await report("daily_closing")).rows;
    assert.equal(line(closing, "Gross sales"), 2350);
    assert.equal(line(closing, "Discounts"), 450);
    assert.equal(line(closing, "Discounts: Promotions and loyalty"), 100);
    assert.equal(line(closing, "Discounts: Service recovery"), 350);
    assert.equal(line(closing, "Discounts: Without a recorded reason"), undefined);
    assert.equal(line(closing, "Tax collected"), 190);

    assert.deepEqual((await report("promotions")).rows, [["Coupon", "Coupon TEN", 1, 100, 0]]);
    assert.deepEqual((await report("compensation")).rows.map((r) => r.at(-1)), [350]);
    assert.ok((await report("discounts")).rows.some((r) => r[2] === "Complimentary Cake"));
  });

  test("never makes the customer a target", async () => {
    const [facts] = await customerFacts(w.restaurantId, new Date(), [person]);
    assert.doesNotMatch(JSON.stringify(facts), /cold|complain|allerg/i);
  });
});

test("a refund of a discounted order returns only what was paid", async () => {
  const order = await w.place(await w.customer("Refund"), [one(await w.dish("Soup", 1000))], { couponCode: "TEN" });
  await w.finish(order.id);
  const before = Number(line((await report("daily_closing")).rows, "Refunds"));
  const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } });
  assert.equal(Number(payment.amount), 990);
  await refundPayment(w.owner, payment.id, "Wrong dish");
  assert.equal(Number(line((await report("daily_closing")).rows, "Refunds")) - before, 900, "sales go back without the tax");
});

test("a delivery taken by staff gets the running happy hour", async () => {
  const happy = await prisma.loyaltyOffer.create({ data: { restaurantId: w.restaurantId, kind: "HAPPY_HOUR", name: "All day", type: "PERCENT", config: { percent: 20 }, window: { days: [], from: "00:00", to: "23:59" } } });
  await prisma.deliverySettings.upsert({ where: { restaurantId: w.restaurantId }, create: { restaurantId: w.restaurantId, isEnabled: true, minOrderAmount: 0, defaultFee: 100 }, update: {} });
  const delivery = await createDeliveryOrder(w.restaurantId, w.userId, createDeliveryOrderSchema.parse({ customerName: "Caller", customerPhone: "+920001112223", deliveryAddress: "1 Test Street, Lahore", paymentMethod: "CASH", items: [{ menuItemId: await w.dish("Pizza", 1000), quantity: 1 }] }));
  const order = await w.read(delivery.orderId);
  assert.deepEqual([order.discountAmount, order.taxAmount, order.totalAmount].map(Number), [200, 80, 980]);
  assert.deepEqual(order.benefits.map((b) => b.kind), ["HAPPY_HOUR"]);
  await prisma.loyaltyOffer.delete({ where: { id: happy.id } });
});

describe("live updates", () => {
  const event = (topic: string, restaurantId: string, ...keys: string[]) => ({ topic, restaurantId, keys }) as unknown as ChangeEvent;

  test("a customer hears about their own points and nobody else's", async () => {
    const [mine, theirs] = [await w.customer("Listener"), await w.customer("Neighbour")];
    const { token } = await startCustomerSession(w.restaurantId, { customerId: mine, channel: "PHONE", contact: "+920001234567", remember: true });
    const signedIn = await venueAudience(w.slug, (name) => (name === identityCookieName(w.restaurantId) ? token : undefined));
    const stranger = await venueAudience(w.slug, () => undefined);
    for (const topic of TOPICS.guestPrivate) {
      assert.equal(signedIn.sees(event(topic, w.restaurantId, mine)), true, topic);
      assert.equal(signedIn.sees(event(topic, w.restaurantId, theirs)), false, topic);
      assert.equal(signedIn.sees(event(topic, other.restaurantId, mine)), false, topic);
      assert.equal(stranger.sees(event(topic, w.restaurantId, mine)), false, topic);
    }
    for (const topic of ["Campaign", "Automation", "Complaint", "ServiceRecovery", "Customer"]) assert.equal(signedIn.sees(event(topic, w.restaurantId, theirs)), false, topic);
  });
});
