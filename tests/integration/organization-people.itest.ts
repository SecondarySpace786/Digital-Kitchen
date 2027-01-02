import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { programSchema } from "@/lib/loyalty/program";
import { prisma } from "@/lib/prisma";
import { NO_REWARDS, type PosDraft } from "@/lib/validations/pos";
import { roleAccess } from "@/lib/viewer";
import { giveOccasionGifts } from "@/services/campaigns/automation.service";
import { createPublicBooking } from "@/services/booking.service";
import { changeComplaint, createComplaint, createComplaintSchema } from "@/services/cx/complaint.service";
import { identityCookieName, readGuestIdentity } from "@/services/cx/identity.service";
import { cxReady } from "@/services/cx/ready";
import { listReturning, recognize } from "@/services/cx/recognition.service";
import { acceptInvitation } from "@/services/loyalty/customer-rewards.service";
import { ensureOpen, reconcile } from "@/services/loyalty/ledger.service";
import { enroll } from "@/services/loyalty/membership.service";
import { syncOrderLoyalty } from "@/services/loyalty/order-loyalty.service";
import type { OrgActor } from "@/services/organization/context";
import { forgetNeighbours } from "@/services/organization/people.service";
import { findBranches } from "@/services/organization/routing.service";
import { submitSale } from "@/services/pos/sale.service";
import { act, addBranch, clearOrgs, createOrg, prove, signIn } from "./organization-world";

let boss: OrgActor, gujrat: string, lahore: string, organizationId: string;
const dishes = new Map<string, string>();
const phone = () => `+92301${String(Math.floor(1e6 + Math.random() * 8e6))}`;
const mail = () => `guest-${randomUUID().slice(0, 8)}@example.test`;
const viewer = (restaurantId: string) => ({ ...roleAccess("OWNER"), userId: boss.userId, email: "t@example.test", name: "Owner", authMode: "traditional", restaurantId, restaurantSlug: "x", restaurantName: "x" }) as never;
const balance = async (...ids: string[]) => (await prisma.customer.findMany({ where: { id: { in: ids } } })).reduce((n, c) => n + c.loyaltyPoints, 0);
const personOf = async (customerId: string) => (await prisma.organizationCustomerLink.findUnique({ where: { customerId } }))?.organizationCustomerId ?? null;
const rules = async (data: object) => { await act(boss, "settings", "rules", data); forgetNeighbours(); boss = await signIn(boss.userId); };

async function buy(restaurantId: string, customerId: string, extra: Partial<PosDraft> = {}) {
  const draft: PosDraft = { orderType: "TAKEAWAY", guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", ...NO_REWARDS, identityChecked: true, notes: "", items: [{ menuItemId: dishes.get(restaurantId)!, quantity: 1, modifierIds: [] }], customerId, ...extra };
  const sale = await submitSale(viewer(restaurantId), { action: "submit", requestId: randomUUID(), orderIds: [], handOver: false, tip: 0, tenders: [], cashReceived: 0, draft } as never);
  return prisma.order.findUniqueOrThrow({ where: { id: sale.orderIds[0] } });
}
/** Served and paid, so points are earned. */
async function finish(orderId: string) {
  const order = await prisma.order.update({ where: { id: orderId }, data: { status: "COMPLETED", completedAt: new Date() } });
  await prisma.payment.create({ data: { restaurantId: order.restaurantId, orderId, amount: order.totalAmount, totalPaid: order.totalAmount, method: "CASH", status: "SUCCEEDED" } });
  await prisma.$transaction((tx) => syncOrderLoyalty(tx, orderId));
}
async function refund(orderId: string) {
  await prisma.payment.updateMany({ where: { orderId }, data: { status: "REFUNDED" } });
  await prisma.$transaction((tx) => syncOrderLoyalty(tx, orderId));
}
const complain = async (restaurantId: string, customerId: string) => {
  await createComplaint(viewer(restaurantId), createComplaintSchema.parse({ customerId, category: "Food temperature", title: "Secret title", description: "Private words of the guest", source: "IN_PERSON" }));
  return prisma.complaint.findFirstOrThrow({ where: { restaurantId, customerId }, orderBy: { createdAt: "desc" } });
};

before(async () => {
  process.env.AUTH_SECRET ??= "integration-test-only";
  await cxReady();
  const org = await createOrg("care");
  ({ organizationId } = org);
  gujrat = org.restaurant.id;
  lahore = await addBranch(org.actor, "Lahore", "LHE-01");
  for (const restaurantId of [gujrat, lahore]) {
    await ensureOpen(restaurantId);
    await prisma.loyaltyProgram.update({ where: { restaurantId }, data: { settings: programSchema.parse({ earn: { mode: "SPEND" }, redeem: { pointValue: 1, maxPercent: 100 }, birthday: { enabled: true, points: 50, daysBefore: 0 }, referral: { enabled: true } }) } });
    const station = (await prisma.kitchenStation.findFirst({ where: { restaurantId } })) ?? (await prisma.kitchenStation.create({ data: { restaurantId, name: "Main", code: "MAIN" } }));
    const category = await prisma.menuCategory.create({ data: { restaurantId, name: "Food" } });
    dishes.set(restaurantId, (await prisma.menuItem.create({ data: { restaurantId, categoryId: category.id, kitchenStationId: station.id, name: "Karahi", basePrice: 1000 } })).id);
  }
  boss = await signIn(org.owner.id);
  await rules({ customers: { shared: true, complaintAlerts: true } });
  await rules({ loyalty: { scope: "ORGANIZATION", branchIds: [] } });
});
after(async () => { await clearOrgs(); await prisma.$disconnect(); });

describe("a record with somebody else's contact on it", () => {
  it("never opens that person's account", async () => {
    const mine = phone(), theirs = mail();
    const victimHome = (await prove(gujrat, "EMAIL", theirs)).customerId!;
    const mixed = await prisma.customer.create({ data: { restaurantId: lahore, name: "Mixed", phone: mine, email: theirs } });
    const attacker = await prove(lahore, "PHONE", mine);
    assert.equal(attacker.customerId, mixed.id);
    const victim = await prove(lahore, "EMAIL", theirs);
    assert.notEqual(victim.customerId, mixed.id, "the proven owner of the email does not get the other record");
    assert.ok((await personOf(mixed.id)) !== (await personOf(victimHome)), "the two people stay apart");
    const person = await prisma.organizationCustomer.findFirstOrThrow({ where: { organizationId, phone: mine } });
    assert.equal(person.email, null);
  });

  it("still lets one browser prove both of its own contacts", async () => {
    const [number, address] = [phone(), mail()];
    const record = await prisma.customer.create({ data: { restaurantId: lahore, name: "Both", phone: number, email: address } });
    const first = await prove(lahore, "PHONE", number);
    assert.equal(first.customerId, record.id);
    assert.equal((await prove(lahore, "EMAIL", address, record.id)).customerId, record.id);
    assert.equal((await prove(lahore, "EMAIL", address)).customerId, record.id, "and is known by either from then on");
  });

  it("is not reached from another branch either", async () => {
    const mine = phone(), theirs = mail();
    const mixed = await prisma.customer.create({ data: { restaurantId: lahore, name: "Mixed again", phone: mine, email: theirs } });
    await prove(lahore, "PHONE", mine);
    const { token } = await prove(gujrat, "EMAIL", theirs);
    const there = await readGuestIdentity(lahore, (name) => (name === identityCookieName(gujrat) ? token : undefined));
    assert.notEqual(there?.customerId, mixed.id);
  });
});

describe("complaints at another branch", () => {
  it("are on the list that the alert opens", async () => {
    const contact = phone();
    const a = (await prove(gujrat, "PHONE", contact)).customerId!, b = (await prove(lahore, "PHONE", contact)).customerId!;
    await complain(gujrat, a);
    const order = await buy(lahore, b);
    await recognize(lahore, { contextType: "ORDER", contextId: order.id, orderId: order.id, channel: "TAKEAWAY" }, { customerId: b });
    const list = await listReturning(viewer(lahore), 1);
    const row = list.rows.find((r) => r.customer?.id === b);
    assert.ok(row, "the guest is listed");
    assert.notEqual(row.state, "NORMAL");
    assert.doesNotMatch(JSON.stringify(list), /Secret title|Private words/);
  });

  it("warn managers when the phone number was only typed, without joining anybody", async () => {
    const contact = phone();
    const a = (await prove(gujrat, "PHONE", contact)).customerId!;
    const complaint = await complain(gujrat, a);
    const alerts = () => prisma.staffAlert.findMany({ where: { restaurantId: lahore, endedAt: null, dedupeKey: { contains: a } } });
    const visit = (contextId = randomUUID()) => recognize(lahore, { contextType: "BOOKING", contextId, bookingId: contextId, channel: "BOOKING", label: "Somebody" }, { phone: contact });
    await visit();
    await visit();
    const [alert, ...more] = await alerts();
    assert.ok(alert, "the manager is told");
    assert.equal(more.length, 0, "once per visit");
    assert.deepEqual([...alert.audience].sort(), ["MANAGEMENT", "OWNER"]);
    assert.match(alert.message, /Confirm who they are/);
    assert.doesNotMatch(alert.title + alert.message, /Secret title|Private words|\+92/);
    assert.equal(await personOf(a) !== null && await prisma.organizationCustomerLink.count({ where: { organizationCustomerId: (await personOf(a))! } }), 1);

    await changeComplaint(viewer(gujrat), complaint.id, { action: "status", status: "RESOLVED", note: "Called the guest", version: complaint.version } as never);
    for (const { id } of await prisma.complaintFollowUp.findMany({ where: { complaintId: complaint.id, completedAt: null } })) {
      const { version } = await prisma.complaint.findUniqueOrThrow({ where: { id: complaint.id } });
      await changeComplaint(viewer(gujrat), complaint.id, { action: "completeFollowUp", followUpId: id, outcome: "SATISFIED", note: "Called", version } as never);
    }
    assert.equal((await alerts()).length, 0, "the notice ends with the complaint");
    await prisma.complaint.update({ where: { id: complaint.id }, data: { onHold: true } });
    await prisma.staffAlert.deleteMany({ where: { restaurantId: lahore, dedupeKey: { contains: a } } });
    await visit();
    assert.equal((await alerts()).length, 0, "nothing is said about a complaint on hold");
  });

  it("stay quiet for other organizations and when the owner switched the notices off", async () => {
    const contact = phone();
    await complain(gujrat, (await prove(gujrat, "PHONE", contact)).customerId!);
    const other = await createOrg("unrelated");
    const visit = (restaurantId: string) => recognize(restaurantId, { contextType: "BOOKING", contextId: randomUUID(), channel: "BOOKING", label: "Somebody" }, { phone: contact });
    await visit(other.restaurant.id);
    assert.equal(await prisma.staffAlert.count({ where: { restaurantId: other.restaurant.id } }), 0);
    await rules({ customers: { complaintAlerts: false } });
    const before = await prisma.staffAlert.count({ where: { restaurantId: lahore } });
    await visit(lahore);
    assert.equal(await prisma.staffAlert.count({ where: { restaurantId: lahore } }), before);
    await rules({ customers: { complaintAlerts: true } });
  });
});

describe("points after they moved", () => {
  const pair = async () => {
    const contact = phone();
    return { a: (await prove(gujrat, "PHONE", contact)).customerId!, b: (await prove(lahore, "PHONE", contact)).customerId! };
  };

  it("takes refunded points back from wherever they are", async () => {
    const { a, b } = await pair();
    const earned = await buy(gujrat, a);
    await finish(earned.id);
    const points = await balance(a, b);
    assert.ok(points >= 10);
    const spend = Math.floor(points / 2);
    const there = await buy(lahore, b, { points: spend });
    await prisma.order.update({ where: { id: there.id }, data: { status: "CANCELLED" } });
    await prisma.$transaction((tx) => syncOrderLoyalty(tx, there.id));
    assert.deepEqual([await balance(a, b), await balance(b)], [points, spend]);
    await refund(earned.id);
    assert.equal(await balance(a, b), 0);
    await refund(earned.id);
    assert.equal(await balance(a, b), 0);
    for (const branch of [gujrat, lahore]) assert.deepEqual((await reconcile(branch)).mismatches, []);
  });

  it("gives a birthday gift once a year, not once per branch", async () => {
    const { a, b } = await pair();
    const today = new Date(), [birthMonth, birthDay] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", month: "2-digit", day: "2-digit" }).format(today).split("-").map(Number);
    for (const [restaurantId, customerId] of [[gujrat, a], [lahore, b]]) {
      await prisma.$transaction((tx) => enroll(tx, restaurantId, customerId, "STAFF"));
      await prisma.membership.update({ where: { customerId }, data: { birthMonth, birthDay } });
    }
    await Promise.all([giveOccasionGifts(gujrat), giveOccasionGifts(lahore)]);
    await giveOccasionGifts(lahore);
    assert.equal(await balance(a, b), 50);
  });

  it("does not welcome a regular guest of another branch as new", async () => {
    const { a, b } = await pair();
    await buy(gujrat, a);
    const friend = (await prove(lahore, "PHONE", phone())).customerId!;
    const { referralCode } = await prisma.$transaction((tx) => enroll(tx, lahore, friend, "STAFF"));
    await assert.rejects(prisma.$transaction((tx) => acceptInvitation(tx, lahore, b, referralCode)), /new customers/);
  });

  it("raises the level in every branch that shares the points", async () => {
    const { a, b } = await pair();
    const levels = await Promise.all([gujrat, lahore].map((restaurantId) => prisma.membershipLevel.create({ data: { restaurantId, name: "Gold", rank: 9, minSpend: 900, minOrders: 0, minPoints: 0 } })));
    for (const [restaurantId, customerId] of [[gujrat, a], [lahore, b]]) await prisma.$transaction((tx) => enroll(tx, restaurantId, customerId, "STAFF"));
    await finish((await buy(gujrat, a)).id);
    const held = await prisma.membership.findMany({ where: { customerId: { in: [a, b] } }, select: { restaurantId: true, levelId: true } });
    assert.deepEqual(new Map(held.map((m) => [m.restaurantId, m.levelId])), new Map([[gujrat, levels[0].id], [lahore, levels[1].id]]));
    await prisma.membershipLevel.deleteMany({ where: { id: { in: levels.map((l) => l.id) } } });
  });

  it("counts a head office coupon once for a person, whichever branch they use it in", async () => {
    const { a, b } = await pair();
    await act(boss, "campaigns", "create", { target: { mode: "ALL" }, name: "Eid offer", type: "PROMOTION", channels: ["IN_APP"], content: { subject: "Eid", body: "Save today" }, coupon: { code: "EID50", type: "FIXED", value: 50, minOrder: 0, perCustomer: 1 } });
    const results = await Promise.allSettled([buy(gujrat, a, { couponCode: "EID50" }), buy(lahore, b, { couponCode: "EID50" })]);
    assert.equal(results.filter((r) => r.status === "fulfilled" && Number(r.value.discountAmount) === 50).length, 1, results.map((r) => (r.status === "rejected" ? String(r.reason) : String(r.value.discountAmount))).join("; "));
  });
});

describe("holidays and far branches", () => {
  it("takes no booking for a day the branch is closed", async () => {
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    await prisma.restaurant.update({ where: { id: lahore }, data: { onlineBookingEnabled: true, openingTime: "00:00", closingTime: "23:59" } });
    await prisma.branch.update({ where: { restaurantId: lahore }, data: { holidays: [{ date: day, name: "Eid" }] } });
    const { slug } = await prisma.restaurant.findUniqueOrThrow({ where: { id: lahore } });
    const booking = (date: string) => createPublicBooking(slug, { type: "RESERVATION", guestName: "Hina", guestPhone: phone(), guestEmail: "", partySize: 2, reservedFor: `${date}T19:00`, notes: "", requestId: randomUUID() } as never, () => undefined);
    await assert.rejects(booking(day), /Eid/);
    await prisma.branch.update({ where: { restaurantId: lahore }, data: { holidays: [] } });
  });

  it("does not call an unchecked branch too far away", async () => {
    for (let i = 1; i <= 8; i += 1) await addBranch(boss, `Near ${i}`, `NR${i}-01`);
    boss = await signIn(boss.userId);
    const found = await findBranches(boss.organization.slug, { mode: "DELIVERY", area: "Model Town", point: null } as never);
    assert.equal(found.rows.length, 10);
    assert.equal(found.rows.filter((r) => /Too far/.test(r.problem ?? "")).length, 0);
  });
});
