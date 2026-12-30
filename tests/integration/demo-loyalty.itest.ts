import test, { before } from "node:test";
import assert from "node:assert/strict";
import "./env";
import { prisma } from "@/lib/prisma";
import { generateDemo, generateSchema, resetDemo } from "@/services/demo/generate.service";
import { runScenario } from "@/services/demo/scenarios";
import { createWorkspace } from "@/services/demo/workspace.service";
import { getOverview, overviewQuery } from "@/services/loyalty/overview.service";
import { reconcile } from "@/services/loyalty/ledger.service";
import { customerFacts } from "@/services/campaigns/audience.service";
import { PRESETS, selectCustomers, type Preset } from "@/lib/loyalty/segments";

let restaurantId: string;
const generate = () => generateDemo(restaurantId, generateSchema.parse({ preset: "small", range: "90d" }));

before(async () => {
  const owner = await prisma.user.create({ data: { name: "Demo test owner", email: `demo-loyalty-${Date.now()}@example.invalid`, passwordHash: "x", role: "OWNER" } });
  restaurantId = (await createWorkspace(owner.id)).restaurantId;
  await generate();
});

const inSync = async () => assert.deepEqual((await reconcile(restaurantId)).mismatches, []);
const newest = async <T>(find: Promise<T | null>) => { const row = await find; assert.ok(row); return row; };
const memberOf = (name: string) => newest(prisma.customer.findFirst({ where: { restaurantId, name: `${name} (demo)` }, orderBy: { createdAt: "desc" }, include: { membership: true, loyaltyEntries: { include: { transaction: true }, orderBy: { createdAt: "asc" } }, vouchers: true } }));
const pointsOf = (member: Awaited<ReturnType<typeof memberOf>>, type: string) => member.loyaltyEntries.filter((e) => e.type === type).reduce((s, e) => s + e.transaction.pointsDelta, 0);

test("generated balances match their history and fill the overview", async () => {
  await inSync();
  const overview = await getOverview(restaurantId, overviewQuery.parse({ period: "this_month" }));
  const months = overview.charts.growth;
  assert.equal(months.length, 12, "quiet months stay on the chart");
  assert.equal(months.at(-1)!.at, overview.period.to.slice(0, 7));
  assert.equal(months.reduce((sum, m) => sum + m.members, 0), overview.now.totalMembers);
  assert.ok(overview.charts.upgrades.every((u) => u.name !== "Bronze"), "a first level is not an upgrade");
  const people = await customerFacts(restaurantId);
  const empty = (Object.keys(PRESETS) as Preset[]).filter((preset) => !selectCustomers(people, { match: "ALL", preset }, new Date()).length);
  assert.deepEqual(empty, [], "segments without anybody");
});

const EXPECT: Record<string, () => Promise<void>> = {
  join: async () => assert.match((await memberOf("Aqsa Javed")).membership!.number, /^M/),
  earn: async () => {
    const member = await memberOf("Omar Farooq");
    const purchase = await prisma.loyaltyPurchase.findFirstOrThrow({ where: { customerId: member.id } });
    assert.equal(member.loyaltyPoints, Math.floor(Number(purchase.amount) / 100));
  },
  redeem: async () => {
    const member = await memberOf("Hina Saleem");
    assert.equal(pointsOf(member, "REDEEMED"), -50);
    assert.equal(member.vouchers[0].status, "USED");
  },
  upgrade: async () => {
    const event = await newest(prisma.membershipEvent.findFirst({ where: { restaurantId, kind: "UPGRADED" }, orderBy: { createdAt: "desc" } }));
    assert.ok(event.createdAt.getTime() > Date.now() - 60_000);
  },
  stamps: async () => assert.equal((await memberOf("Nida Aslam")).vouchers.filter((v) => v.source === "STAMP" && v.status === "ACTIVE").length, 1),
  birthday: async () => {
    const member = await memberOf("Zoya Malik");
    assert.equal(pointsOf(member, "BIRTHDAY_BONUS"), 100);
    assert.ok(await prisma.demoMessage.count({ where: { restaurantId, recipient: member.email! } }), "no birthday email in the demo inbox");
  },
  referral: async () => {
    const host = await memberOf("Hamza Yousaf");
    assert.equal(pointsOf(host, "REFERRAL_BONUS"), 100);
    assert.equal(await prisma.referral.count({ where: { referrerId: host.id, status: "QUALIFIED" } }), 1);
  },
  "coupon-issue": async () => assert.equal((await memberOf("Mehreen Shah")).vouchers[0].source, "STAFF"),
  "coupon-redeem": async () => {
    const member = await memberOf("Taimoor Ali");
    const order = await prisma.order.findFirstOrThrow({ where: { customerId: member.id }, include: { benefits: true } });
    assert.equal(Number(order.discountAmount), Math.round(Number(order.subtotal) * 15) / 100);
    assert.deepEqual(order.benefits.map((b) => [b.kind, b.status]), [["COUPON", "USED"]]);
  },
  expire: async () => {
    const member = await memberOf("Rabia Khan");
    assert.equal(member.loyaltyPoints, 0);
    assert.equal(pointsOf(member, "EXPIRED"), -80);
  },
  inactive: async () => {
    const member = await memberOf("Saad Rauf");
    assert.equal(member.vouchers.filter((v) => v.source === "AUTOMATION").length, 1);
    assert.ok(await prisma.demoMessage.count({ where: { restaurantId, recipient: member.email!, body: { contains: "COMEBACK20" } } }), "no win-back email in the demo inbox");
  },
  automation: async () => {
    const run = await newest(prisma.automationRun.findFirst({ where: { restaurantId, automation: { name: "Fifth order thank you" } }, orderBy: { createdAt: "desc" } }));
    assert.ok(run.createdAt.getTime() > Date.now() - 60_000);
    assert.equal(run.status, "DONE");
  },
  campaign: async () => {
    const campaign = await newest(prisma.campaign.findFirst({ where: { restaurantId, name: { startsWith: "Demo send" } } }));
    assert.equal(campaign.status, "COMPLETED");
    assert.ok(await prisma.marketingMessage.count({ where: { campaignId: campaign.id, status: "SENT", channel: "EMAIL" } }));
  },
  refund: async () => {
    const member = await memberOf("Komal Raza");
    assert.equal(member.loyaltyPoints, 0);
    assert.ok(pointsOf(member, "EARNED") > 0);
    assert.equal(pointsOf(member, "EARNED"), -pointsOf(member, "REVERSED"));
  },
  reverse: async () => {
    const member = await memberOf("Junaid Iqbal");
    assert.ok(member.loyaltyPoints === 0 && -pointsOf(member, "REVERSED") < pointsOf(member, "EARNED"));
  },
};

for (const [id, check] of Object.entries(EXPECT)) {
  test(`scenario loyalty-${id}`, async () => {
    await runScenario(restaurantId, `loyalty-${id}`);
    await check();
    await inSync();
  });
}

test("reset leaves nothing behind and the same data can be generated again", async () => {
  await resetDemo(restaurantId);
  const where = { restaurantId };
  assert.deepEqual(await Promise.all([
    prisma.membership.count({ where }), prisma.loyaltyEntry.count({ where }), prisma.voucher.count({ where }), prisma.campaign.count({ where }), prisma.marketingMessage.count({ where }), prisma.loyaltyEvent.count({ where }), prisma.loyaltyJob.count({ where }), prisma.demoMessage.count({ where }),
  ]), [0, 0, 0, 0, 0, 0, 0, 0]);
  await generate();
  await inSync();
});
