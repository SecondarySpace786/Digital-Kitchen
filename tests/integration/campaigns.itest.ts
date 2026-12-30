import "./env";
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { automationSchema, campaignSchema, type ConsentChannel } from "@/lib/loyalty/campaigns";
import { programSchema } from "@/lib/loyalty/program";
import { prisma } from "@/lib/prisma";
import { customerFacts, previewAudience } from "@/services/campaigns/audience.service";
import { giveOccasionGifts, processEvents, runCalendarRules, saveAutomation, sendExpiryNotices } from "@/services/campaigns/automation.service";
import { finishCampaigns, moveCampaign, retryCampaignFailures, saveCampaign, startDueCampaigns } from "@/services/campaigns/campaign.service";
import { saveConsents, unsubscribe, unsubscribeLink } from "@/services/campaigns/consent.service";
import { deliverMessages } from "@/services/campaigns/message.service";
import { runLoyaltyJobs } from "@/services/campaigns/scheduler.service";
import { post } from "@/services/loyalty/ledger.service";
import { enroll } from "@/services/loyalty/membership.service";
import { loyaltyWorld, removeWorlds, type LoyaltyWorld } from "./loyalty-world";

let w: LoyaltyWorld;
const ids: string[] = [];
const DAY = 86_400_000;
const allow = (customerId: string, ...channels: ConsentChannel[]) => prisma.$transaction((tx) => saveConsents(tx, { restaurantId: w.restaurantId, customerId, changes: Object.fromEntries(channels.map((c) => [c, true])), source: "Test" }));
const campaign = async (data: object = {}) => (await saveCampaign(w.owner, null, campaignSchema.parse({ name: "Eid offer", audience: { mode: "ALL" }, channels: ["EMAIL"], content: { subject: "Hello {{name}}", body: "Hi {{name}} from {{restaurant}}" }, ...data }))).id;
const approve = async (id: string) => { await moveCampaign(w.owner, id, "submit"); await moveCampaign(w.owner, id, "approve"); };
const status = async (id: string) => (await prisma.campaign.findUniqueOrThrow({ where: { id } })).status;
const messages = (campaignId: string) => prisma.marketingMessage.findMany({ where: { campaignId } });

beforeEach(async () => { w = await loyaltyWorld("campaign"); ids.push(w.restaurantId); });
after(() => removeWorlds(ids));
before(() => { process.env.AUTH_SECRET ||= "test-secret"; });

describe("campaigns", () => {
  test("only people who agreed get it, nobody twice, even with two schedulers", async () => {
    const [yes, no] = await Promise.all([w.customer("Yes"), w.customer("No")]);
    await allow(yes, "EMAIL");
    const id = await campaign();
    assert.equal(await startDueCampaigns(w.restaurantId), 0, "a draft never starts");
    await moveCampaign(w.owner, id, "submit");
    assert.equal(await startDueCampaigns(w.restaurantId), 0, "nor does one waiting for approval");
    await moveCampaign(w.owner, id, "approve");
    await Promise.all([startDueCampaigns(w.restaurantId), startDueCampaigns(w.restaurantId)]);
    await Promise.all([deliverMessages(w.restaurantId), deliverMessages(w.restaurantId)]);
    await Promise.all([finishCampaigns(w.restaurantId), finishCampaigns(w.restaurantId)]);
    const sent = await messages(id);
    assert.deepEqual(sent.map((m) => [m.customerId, m.status, m.attempts]), [[yes, "SENT", 1]]);
    assert.equal(sent[0].subject, "Hello Yes");
    assert.ok(!sent.some((m) => m.customerId === no));
    assert.equal(await status(id), "COMPLETED");
  });

  test("someone who unsubscribes after it was scheduled gets nothing", async () => {
    const person = await w.customer("Leaver");
    await allow(person, "EMAIL");
    const id = await campaign();
    await approve(id);
    await startDueCampaigns(w.restaurantId);
    await unsubscribe(unsubscribeLink(person, "EMAIL").split("/unsubscribe/")[1]);
    await deliverMessages(w.restaurantId);
    const [message] = await messages(id);
    assert.equal(message.status, "SUPPRESSED");
    const history = await prisma.marketingConsentEvent.findMany({ where: { customerId: person }, orderBy: { createdAt: "asc" } });
    assert.deepEqual(history.map((h) => h.granted), [true, false]);
    await assert.rejects(unsubscribe(`${person}.EMAIL.forged`), /not valid/);
  });

  test("pause, resume and cancel stop messages that are still waiting", async () => {
    for (const name of ["A", "B"]) await allow(await w.customer(name), "EMAIL");
    const id = await campaign();
    await approve(id);
    await startDueCampaigns(w.restaurantId);
    await deliverMessages(w.restaurantId, { limit: 1 });
    await moveCampaign(w.owner, id, "pause");
    assert.equal((await deliverMessages(w.restaurantId)).sent, 0);
    await moveCampaign(w.owner, id, "resume");
    assert.equal(await status(id), "PROCESSING");
    await moveCampaign(w.owner, id, "cancel");
    await deliverMessages(w.restaurantId);
    assert.deepEqual((await messages(id)).map((m) => m.status).sort(), ["CANCELLED", "SENT"]);
    await assert.rejects(moveCampaign(w.owner, id, "resume"));
  });

  test("a time on the restaurant's clock, and a weekly repeat", async () => {
    await allow(await w.customer("Weekly"), "IN_APP");
    const id = await campaign({ channels: ["IN_APP"], scheduledFor: "2027-01-15T19:00", repeat: "WEEKLY" });
    const row = await prisma.campaign.findUniqueOrThrow({ where: { id } });
    assert.equal(row.scheduledAt!.toISOString(), "2027-01-15T14:00:00.000Z");
    await approve(id);
    assert.equal(await startDueCampaigns(w.restaurantId, new Date("2027-01-15T13:59:00Z")), 0);
    const due = new Date("2027-01-15T14:01:00Z");
    assert.equal(await startDueCampaigns(w.restaurantId, due), 1);
    await deliverMessages(w.restaurantId, { now: due });
    await finishCampaigns(w.restaurantId, due);
    const next = await prisma.campaign.findUniqueOrThrow({ where: { id } });
    assert.deepEqual([next.status, next.scheduledAt!.toISOString()], ["SCHEDULED", "2027-01-22T14:00:00.000Z"]);
  });

  test("a server that stopped while sending never sends again by itself", async () => {
    await allow(await w.customer("Crash"), "EMAIL");
    const id = await campaign();
    await approve(id);
    await startDueCampaigns(w.restaurantId);
    await prisma.marketingMessage.updateMany({ where: { campaignId: id }, data: { status: "SENDING", leaseUntil: new Date(Date.now() - 1000), attempts: 1 } });
    await deliverMessages(w.restaurantId);
    await finishCampaigns(w.restaurantId);
    assert.equal((await messages(id))[0].status, "FAILED");
    assert.equal(await status(id), "FAILED");
    await retryCampaignFailures(w.owner, id);
    await deliverMessages(w.restaurantId);
    await finishCampaigns(w.restaurantId);
    assert.deepEqual([(await messages(id))[0].status, await status(id)], ["SENT", "COMPLETED"]);
  });

  test("the weekly limit holds promotions back", async () => {
    await w.program({ messages: { perWeek: 1 } });
    await allow(await w.customer("Often"), "EMAIL");
    const both = [await campaign(), await campaign({ name: "Second" })];
    for (const id of both) await approve(id);
    await startDueCampaigns(w.restaurantId);
    const result = await deliverMessages(w.restaurantId);
    assert.deepEqual([result.sent, result.suppressed], [1, 1]);
  });

  test("the preview counts who can really be reached", async () => {
    const [a] = await Promise.all([w.customer("A"), w.customer("B")]);
    await allow(a, "EMAIL");
    const preview = await previewAudience(w.restaurantId, { mode: "ALL" }, ["EMAIL", "IN_APP"]);
    assert.deepEqual([preview.matched, ...preview.channels.map((c) => c.eligible)], [2, 1, 0]);
  });
});

const rule = (data: object) => saveAutomation(w.owner, null, automationSchema.parse({ name: "Rule", conditions: {}, isActive: true, ...data }));

describe("automations", () => {
  test("the fifth order gives one dessert coupon; replays and the sixth order give nothing", async () => {
    const cake = await w.dish("Dessert", 300);
    const offer = await prisma.loyaltyOffer.create({ data: { restaurantId: w.restaurantId, kind: "COUPON", code: "DESSERT", name: "Free dessert", type: "FREE_DESSERT", config: { menuItemId: cake } } });
    await rule({ trigger: "ORDER_COMPLETED", conditions: { orderCount: 5 }, actions: [{ type: "ISSUE_COUPON", offerId: offer.id }] });
    const person = await w.customer("Fifth");
    const vouchers = () => prisma.voucher.count({ where: { customerId: person, source: "AUTOMATION" } });
    for (let n = 1; n <= 6; n++) {
      await w.buy(person, 500);
      await Promise.all([processEvents(w.restaurantId), processEvents(w.restaurantId)]);
      assert.equal(await vouchers(), n >= 5 ? 1 : 0, `after order ${n}`);
    }
    await prisma.loyaltyEvent.updateMany({ where: { restaurantId: w.restaurantId }, data: { processedAt: null } });
    await processEvents(w.restaurantId);
    assert.equal(await vouchers(), 1, "after a replay");
    assert.equal(await prisma.automationRun.count({ where: { restaurantId: w.restaurantId } }), 1);
  });

  test("repeating every second order, reaching an amount, and a coupon that ended", async () => {
    const ended = await prisma.loyaltyOffer.create({ data: { restaurantId: w.restaurantId, kind: "COUPON", code: "ENDED", name: "Ended", type: "FIXED", config: { amount: 1 }, endsAt: new Date(0) } });
    await rule({ name: "Second", trigger: "ORDER_COMPLETED", repeat: "EVERY", conditions: { orderCount: 2 }, actions: [{ type: "AWARD_POINTS", points: 7 }] });
    await rule({ name: "Reach", trigger: "SPEND_REACHED", value: 2500, actions: [{ type: "AWARD_POINTS", points: 1000 }, { type: "ISSUE_COUPON", offerId: ended.id }] });
    const person = await w.customer("Repeat");
    for (let n = 0; n < 4; n++) await w.buy(person, 1000);
    await processEvents(w.restaurantId);
    assert.equal(await w.points(person), 40 + 14 + 1000);
    assert.equal((await prisma.automationRun.findFirstOrThrow({ where: { automation: { name: "Reach" }, restaurantId: w.restaurantId } })).status, "PROBLEM");
  });

  test("15, 30 and 60 days without an order each act once, and an order starts the count again", async () => {
    const person = await w.customer("Away");
    await w.buy(person, 1000);
    const last = Date.now();
    for (const days of [15, 30, 60]) await rule({ name: `Away ${days}`, trigger: "INACTIVE", value: days, repeat: "EVERY", actions: [{ type: "AWARD_POINTS", points: days }] });
    const total = async (days: number) => { await runCalendarRules(w.restaurantId, new Date(last + days * DAY + 60_000)); await runCalendarRules(w.restaurantId, new Date(last + days * DAY + 60_000)); return w.points(person); };
    assert.deepEqual([await total(14), await total(15), await total(29), await total(30), await total(60), await total(90)], [10, 25, 25, 55, 115, 115]);
  });

  test("a birthday gift comes once a year, whoever runs it", async () => {
    const treat = await prisma.loyaltyReward.create({ data: { restaurantId: w.restaurantId, name: "Birthday cake", type: "FIXED", config: { amount: 200 }, points: 100 } });
    await w.program(programSchema.parse({ birthday: { enabled: true, points: 50, rewardId: treat.id, daysBefore: 3 } }));
    const person = await w.customer("Leap");
    await prisma.$transaction((tx) => enroll(tx, w.restaurantId, person, "STAFF"));
    await prisma.membership.update({ where: { customerId: person }, data: { birthMonth: 2, birthDay: 29 } });
    await allow(person, "EMAIL", "BIRTHDAY");
    const on = (iso: string) => Promise.all([giveOccasionGifts(w.restaurantId, new Date(iso)), giveOccasionGifts(w.restaurantId, new Date(iso))]);
    await on("2027-02-24T10:00:00Z");
    assert.equal(await w.points(person), 0);
    await on("2027-02-25T10:00:00Z");
    await on("2027-02-28T10:00:00Z");
    assert.equal(await w.points(person), 50, "28 February in a normal year");
    assert.equal(await prisma.voucher.count({ where: { customerId: person, source: "BIRTHDAY" } }), 1);
    assert.equal(await prisma.marketingMessage.count({ where: { customerId: person, purpose: "BIRTHDAY" } }), 1);
    await on("2028-02-29T10:00:00Z");
    assert.equal(await w.points(person), 100);
  });

  test("expiry notices go once, and only to people who asked for them", async () => {
    const [asked, silent] = await Promise.all([w.customer("Asked"), w.customer("Silent")]);
    await allow(asked, "EMAIL", "REWARDS");
    for (const customerId of [asked, silent]) await prisma.$transaction((tx) => post(tx, { restaurantId: w.restaurantId, customerId, type: "ADJUSTMENT", points: 40, key: `x:${customerId}`, reason: "Test", expiresAt: new Date(Date.now() + 5 * DAY) }));
    assert.equal((await sendExpiryNotices(w.restaurantId)).notices, 1);
    assert.equal((await sendExpiryNotices(w.restaurantId)).notices, 0);
  });
});

test("the scheduler runs one job at a time and carries on after a crash", async () => {
  await Promise.all([runLoyaltyJobs(w.restaurantId), runLoyaltyJobs(w.restaurantId)]);
  const jobs = await prisma.loyaltyJob.findMany({ where: { restaurantId: w.restaurantId } });
  assert.deepEqual(jobs.map((j) => [j.name, j.lastStatus]).sort(), [["campaigns", "OK"], ["daily", "OK"]]);
  await prisma.loyaltyJob.updateMany({ where: { restaurantId: w.restaurantId }, data: { leaseUntil: new Date(Date.now() + 60_000) } });
  assert.equal((await runLoyaltyJobs(w.restaurantId)).campaigns, null, "another server is busy");
  await prisma.loyaltyJob.updateMany({ where: { restaurantId: w.restaurantId }, data: { leaseUntil: new Date(Date.now() - 1) } });
  assert.ok((await runLoyaltyJobs(w.restaurantId)).campaigns);
});

test("targeting never reads complaints, staff notes or allergies", async () => {
  await w.customer("Private");
  const [facts] = await customerFacts(w.restaurantId);
  assert.ok(!Object.keys(facts).some((key) => /complain|note|allerg|flag|recover/i.test(key)));
});
