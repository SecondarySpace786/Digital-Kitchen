import "./env";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { normalizePhone } from "@/lib/cx/recognition";
import { programSchema } from "@/lib/loyalty/program";
import { prisma } from "@/lib/prisma";
import { NO_REWARDS, type PosDraft } from "@/lib/validations/pos";
import { roleAccess } from "@/lib/viewer";
import { createComplaint, createComplaintSchema } from "@/services/cx/complaint.service";
import { confirmCode, forgetIdentity, identityCookieName, readGuestIdentity } from "@/services/cx/identity.service";
import { cxReady } from "@/services/cx/ready";
import { acknowledgeRecognition, activeAttention, recognize } from "@/services/cx/recognition.service";
import { ensureOpen, post, reconcile } from "@/services/loyalty/ledger.service";
import { enroll } from "@/services/loyalty/membership.service";
import { claimReward } from "@/services/loyalty/voucher.service";
import { walletOf } from "@/services/loyalty/wallet.service";
import { forgetNeighbours } from "@/services/organization/people.service";
import { submitSale } from "@/services/pos/sale.service";
import { getWallet } from "@/services/pos/rewards.service";
import { searchCustomers } from "@/services/pos/catalog.service";
import { act, addBranch, addPerson, clearOrgs, createOrg, read, signIn } from "./organization-world";
import type { OrgActor } from "@/services/organization/context";

let boss: OrgActor, gujrat: string, lahore: string, organizationId: string;
const phone = () => `+92300${String(Math.floor(1e6 + Math.random() * 8e6))}`;
const viewer = (restaurantId: string, role: "OWNER" | "WAITER" | "KITCHEN" | "RECEPTIONIST" = "OWNER") =>
  ({ ...roleAccess(role), userId: boss.userId, email: "t@example.test", name: role, authMode: "traditional", restaurantId, restaurantSlug: "x", restaurantName: "x" }) as never;

/** Types the code that was sent to this phone or email. */
async function prove(restaurantId: string, channel: "PHONE" | "EMAIL", contact: string) {
  const clean = channel === "PHONE" ? normalizePhone(contact) : contact;
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET!;
  await prisma.contactVerification.create({ data: { restaurantId, channel, contact: clean, codeHash: createHmac("sha256", secret).update(`${restaurantId}:${clean}:123456`).digest("hex"), expiresAt: new Date(Date.now() + 60_000) } });
  return confirmCode(restaurantId, { action: "confirm", channel, contact: clean, code: "123456", remember: true });
}
const give = (restaurantId: string, customerId: string, points: number) => prisma.$transaction((tx) => post(tx, { restaurantId, customerId, type: "EARNED", points, key: randomUUID(), reason: "Test meal" }));
const points = async (id: string) => (await prisma.customer.findUniqueOrThrow({ where: { id } })).loyaltyPoints;
const dishes = new Map<string, string>();
async function buy(restaurantId: string, customerId: string, extra: Partial<PosDraft>) {
  const draft: PosDraft = { orderType: "TAKEAWAY", guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "", ...NO_REWARDS, identityChecked: true, notes: "", items: [{ menuItemId: dishes.get(restaurantId)!, quantity: 1, modifierIds: [] }], customerId, ...extra };
  const sale = await submitSale(viewer(restaurantId), { action: "submit", requestId: randomUUID(), orderIds: [], handOver: false, tip: 0, tenders: [], cashReceived: 0, draft } as never);
  return prisma.order.findUniqueOrThrow({ where: { id: sale.orderIds[0] } });
}

before(async () => {
  process.env.AUTH_SECRET ??= "integration-test-only";
  await cxReady();
  const org = await createOrg("people");
  organizationId = org.organizationId;
  gujrat = org.restaurant.id;
  lahore = await addBranch(org.actor, "Lahore", "LHE-01");
  for (const restaurantId of [gujrat, lahore]) {
    await ensureOpen(restaurantId);
    await prisma.loyaltyProgram.update({ where: { restaurantId }, data: { settings: programSchema.parse({ earn: { mode: "SPEND" }, redeem: { pointValue: 1, maxPercent: 100 } }) } });
    const station = await prisma.kitchenStation.findFirst({ where: { restaurantId } }) ?? await prisma.kitchenStation.create({ data: { restaurantId, name: "Main", code: "MAIN" } });
    const category = await prisma.menuCategory.create({ data: { restaurantId, name: "Food" } });
    dishes.set(restaurantId, (await prisma.menuItem.create({ data: { restaurantId, categoryId: category.id, kitchenStationId: station.id, name: "Karahi", basePrice: 1000 } })).id);
  }
  boss = await signIn(org.owner.id);
});
after(async () => { await clearOrgs(); await prisma.$disconnect(); });

const rules = async (data: object) => { await act(boss, "settings", "rules", data); forgetNeighbours(); boss = await signIn(boss.userId); };

describe("customers of several branches", () => {
  it("joins nobody until the owner switches sharing on", async () => {
    const contact = phone();
    const a = await prove(gujrat, "PHONE", contact), b = await prove(lahore, "PHONE", contact);
    assert.notEqual(a.customerId, b.customerId);
    assert.equal(await prisma.organizationCustomerLink.count({ where: { restaurantId: { in: [gujrat, lahore] } } }), 0);
    await assert.rejects(rules({ loyalty: { scope: "ORGANIZATION", branchIds: [] } }), /share customers first/);

    await rules({ customers: { shared: true } });
    assert.deepEqual(await act(boss, "customers", "match", {}), { linked: 2 });
    const links = await prisma.organizationCustomerLink.findMany({ where: { customerId: { in: [a.customerId!, b.customerId!] } } });
    assert.equal(new Set(links.map((l) => l.organizationCustomerId)).size, 1);
    assert.deepEqual(await act(boss, "customers", "match", {}), { linked: 0 });
  });

  it("never joins people because of their name or an unproven contact", async () => {
    const contact = phone();
    const proven = await prove(gujrat, "PHONE", contact);
    await prisma.customer.update({ where: { id: proven.customerId! }, data: { name: "Ali Khan" } });
    const typed = await prisma.customer.create({ data: { restaurantId: lahore, name: "Ali Khan", phone: contact } });
    assert.equal((await walletOf(prisma, typed.id)).others.length, 0);
    const list = await read<{ duplicates: { records: { id: string }[] }[] }>(boss, "customers");
    const pair = list.duplicates.find((d) => d.records.some((r) => r.id === typed.id))!;
    assert.deepEqual(pair.records.map((r) => r.id).sort(), [typed.id, proven.customerId!].sort());

    await act(boss, "customers", "join", { first: proven.customerId, second: typed.id });
    assert.equal((await prisma.organizationCustomerLink.findUniqueOrThrow({ where: { customerId: typed.id } })).provedBy, "STAFF");
    await act(boss, "customers", "separate", { customerId: typed.id });
    await act(boss, "customers", "match", {});
    const links = await prisma.organizationCustomerLink.findMany({ where: { customerId: { in: [typed.id, proven.customerId!] } } });
    assert.equal(new Set(links.map((l) => l.organizationCustomerId)).size, 2, "a separated record stays separate");

    const stranger = await prisma.customer.create({ data: { restaurantId: lahore, name: "Ali Khan", phone: phone() } });
    await assert.rejects(act(boss, "customers", "join", { first: proven.customerId, second: stranger.id }), /different phone numbers/);
  });

  it("recognises a remembered browser in the other branch and lets it sign out", async () => {
    const contact = phone();
    const { token, customerId } = await prove(gujrat, "PHONE", contact);
    const browser = (name: string) => (name === identityCookieName(gujrat) ? token : undefined);
    const there = await readGuestIdentity(lahore, browser);
    assert.ok(there?.customerId && there.customerId !== customerId);
    assert.equal((await prisma.customer.findUniqueOrThrow({ where: { id: there.customerId } })).restaurantId, lahore);
    assert.equal((await readGuestIdentity(lahore, browser))!.customerId, there.customerId);
    await forgetIdentity(lahore, browser, false);
    assert.equal(await readGuestIdentity(lahore, browser), null);
    assert.equal(await readGuestIdentity(gujrat, browser), null);
  });

  it("does not know anybody from another organization", async () => {
    const other = await createOrg("stranger");
    const contact = phone();
    const { token } = await prove(other.restaurant.id, "PHONE", contact);
    assert.equal(await readGuestIdentity(lahore, (name) => (name === identityCookieName(other.restaurant.id) ? token : undefined)), null);
    const here = await prove(gujrat, "PHONE", contact);
    await assert.rejects(read(other.actor, "customers", `person=${here.customerId}`), /not found/);
    const waiter = await addPerson(gujrat, "Waiter One", "WAITER");
    assert.equal((await signIn(waiter.id).catch(() => null))?.can("org.customers") ?? false, false);
  });

  it("tells the next branch what to check after a complaint elsewhere", async () => {
    const contact = phone();
    const first = await prove(gujrat, "PHONE", contact);
    await prisma.customer.update({ where: { id: first.customerId! }, data: { name: "Sana" } });
    const complaint = await createComplaint(viewer(gujrat), createComplaintSchema.parse({ customerId: first.customerId, category: "Food temperature", title: "Secret: cold biryani", description: "Private words of the guest", source: "IN_PERSON" }));
    const complaintId = (await prisma.complaint.findFirstOrThrow({ where: { restaurantId: gujrat, customerId: first.customerId! } })).id;
    assert.ok(complaint);
    const second = await prove(lahore, "PHONE", contact);
    const visit = (channel: "BOOKING" | "TAKEAWAY", contextId: string) => recognize(lahore, { contextType: channel === "BOOKING" ? "BOOKING" : "ORDER", contextId, channel, orderId: channel === "TAKEAWAY" ? contextId : null }, { customerId: second.customerId });
    const order = await buy(lahore, second.customerId!, {});
    await visit("TAKEAWAY", order.id);
    await visit("TAKEAWAY", order.id);
    await visit("BOOKING", randomUUID());

    const alerts = await prisma.staffAlert.findMany({ where: { restaurantId: lahore } });
    const manager = alerts.filter((a) => a.audience.includes("MANAGEMENT"));
    assert.equal(manager.length, 1, "one notice for one visit");
    assert.match(manager[0].message, /Previous concern: Food temperature, at /);
    const kitchen = alerts.find((a) => a.audience.includes("KITCHEN"))!;
    assert.match(kitchen.message, /hot before it leaves/);
    for (const alert of alerts) assert.doesNotMatch(`${alert.title} ${alert.message}`, /Secret|Private words/);
    assert.equal(await prisma.complaint.count({ where: { restaurantId: lahore } }), 0, "the complaint is not copied");

    const seen = await activeAttention(viewer(lahore));
    const row = seen.find((r) => r.customerId === second.customerId)!;
    assert.ok(row.history!.branch);
    await acknowledgeRecognition(viewer(lahore), row.id);
    const events = await prisma.complaintEvent.findMany({ where: { complaintId, kind: "BRANCH" }, orderBy: { createdAt: "asc" } });
    assert.match(events.at(-1)!.message, /Lahore looked after the guest/);

    await prisma.complaint.update({ where: { id: complaintId }, data: { createdAt: new Date(Date.now() - 400 * 86_400_000), status: "CLOSED", resolvedAt: new Date(Date.now() - 399 * 86_400_000) } });
    const later = await activeAttention(viewer(lahore));
    assert.equal(later.find((r) => r.customerId === second.customerId), undefined, "old and solved complaints stop counting");
  });

  it("shows one profile with each branch's visits", async () => {
    const contact = phone();
    const a = await prove(gujrat, "PHONE", contact), b = await prove(lahore, "PHONE", contact);
    await buy(gujrat, a.customerId!, {});
    await buy(lahore, b.customerId!, {});
    await buy(lahore, b.customerId!, {});
    const person = (await prisma.organizationCustomerLink.findUniqueOrThrow({ where: { customerId: a.customerId! } })).organizationCustomerId;
    const profile = await read<{ branches: { branchId: string; visits: number; spent: number }[]; favourites: { ordered: { name: string; quantity: number }[] } }>(boss, "customers", `person=${person}`);
    assert.deepEqual(profile.branches.map((r) => [r.branchId, r.visits, r.spent]), [[lahore, 2, 2000], [gujrat, 1, 1000]]);
    assert.deepEqual(profile.favourites.ordered, [{ name: "Karahi", quantity: 3 }]);
    const list = await read<{ rows: { id: string; orders: number; branches: string[] }[] }>(boss, "customers", `show=SEVERAL&q=${encodeURIComponent(contact)}`);
    assert.deepEqual(list.rows.map((r) => [r.id, r.orders, r.branches.length]), [[person, 3, 2]]);
  });
});

describe("points of several branches", () => {
  const pair = async (earned: number) => {
    const contact = phone();
    const a = (await prove(gujrat, "PHONE", contact)).customerId!, b = (await prove(lahore, "PHONE", contact)).customerId!;
    await give(gujrat, a, earned);
    return { a, b };
  };

  it("keeps points in each branch until the owner shares them", async () => {
    const { b } = await pair(200);
    assert.equal((await getWallet(viewer(lahore), b)).points, 0);
    await assert.rejects(buy(lahore, b, { points: 200 }));
  });

  it("spends 200 points earned in Gujrat at Lahore", async () => {
    await rules({ loyalty: { scope: "ORGANIZATION", branchIds: [] } });
    const { a, b } = await pair(200);
    assert.equal((await getWallet(viewer(lahore), b)).points, 200);
    assert.equal((await searchCustomers(viewer(lahore), (await prisma.customer.findUniqueOrThrow({ where: { id: b } })).phone!))[0].loyaltyPoints, 200);
    const order = await buy(lahore, b, { points: 200 });
    assert.equal(Number(order.totalAmount), 800);
    assert.deepEqual([await points(a), await points(b)], [0, 0]);
    for (const branch of [gujrat, lahore]) assert.deepEqual((await reconcile(branch)).mismatches, []);
    const moved = await prisma.loyaltyEntry.findMany({ where: { customerId: { in: [a, b] }, type: "MOVED" }, include: { transaction: true } });
    assert.equal(moved.reduce((sum, m) => sum + m.transaction.pointsDelta, 0), 0);
  });

  it("never spends the same points in two branches at once", async () => {
    const { a, b } = await pair(200);
    const results = await Promise.allSettled([buy(lahore, b, { points: 200 }), buy(gujrat, a, { points: 200 }), buy(lahore, b, { points: 200 }), buy(gujrat, a, { points: 200 })]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1, results.map((r) => (r.status === "rejected" ? String(r.reason) : "ok")).join("; "));
    assert.equal((await points(a)) + (await points(b)), 0);
  });

  it("swaps shared points for a reward of the visited branch once", async () => {
    const { a, b } = await pair(150);
    const reward = await prisma.loyaltyReward.create({ data: { restaurantId: lahore, name: "Free tea", type: "FIXED", config: { amount: 100 }, points: 120 } });
    const requestId = randomUUID();
    const claim = () => prisma.$transaction((tx) => claimReward(tx, { restaurantId: lahore, customerId: b, rewardId: reward.id, requestId }));
    assert.equal((await claim()).id, (await claim()).id);
    assert.equal((await points(a)) + (await points(b)), 30);
  });

  it("uses a head office voucher in one branch only", async () => {
    const { a, b } = await pair(0 + 1);
    const person = (await prisma.organizationCustomerLink.findUniqueOrThrow({ where: { customerId: a } })).organizationCustomerId;
    const gift = { personId: person, requestId: randomUUID(), name: "Sorry", type: "FIXED", value: 300, minOrder: 0, validDays: 30, reason: "Waited too long" };
    await act(boss, "customers", "give", gift);
    await act(boss, "customers", "give", gift);
    const [voucher, ...more] = await prisma.voucher.findMany({ where: { customerId: { in: [a, b] } } });
    assert.equal(more.length, 0);
    assert.deepEqual((await getWallet(viewer(lahore), b)).vouchers.map((v) => v.id), [voucher.id]);
    const results = await Promise.allSettled([buy(lahore, b, { voucherIds: [voucher.id] }), buy(gujrat, a, { voucherIds: [voucher.id] })]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1, results.map((r) => (r.status === "rejected" ? String(r.reason) : "ok")).join("; "));
    const done = results.flatMap((r) => (r.status === "fulfilled" ? [Number(r.value.totalAmount)] : []));
    assert.deepEqual(done, [700]);
  });

  it("shares points only between the selected branches", async () => {
    const sialkot = await addBranch(boss, "Sialkot", "SKT-01");
    boss = await signIn(boss.userId);
    await rules({ loyalty: { scope: "SELECTED", branchIds: [gujrat, lahore] } });
    const contact = phone();
    const a = (await prove(gujrat, "PHONE", contact)).customerId!, c = (await prove(sialkot, "PHONE", contact)).customerId!;
    await give(gujrat, a, 50);
    assert.equal((await walletOf(prisma, c)).elsewhere, 0);
    const b = (await prove(lahore, "PHONE", contact)).customerId!;
    assert.equal((await walletOf(prisma, b)).elsewhere, 50);
    // A membership paused in one branch keeps its points there.
    await prisma.$transaction((tx) => enroll(tx, gujrat, a, "STAFF"));
    await prisma.membership.update({ where: { customerId: a }, data: { status: "SUSPENDED" } });
    assert.equal((await walletOf(prisma, b)).elsewhere, 0);
    await assert.rejects(rules({ customers: { shared: false } }), /Set the points back/);
    assert.ok(organizationId);
  });
});
