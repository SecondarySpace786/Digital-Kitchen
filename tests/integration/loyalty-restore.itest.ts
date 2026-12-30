import "./env";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { buildZip, parseBackup } from "@/lib/backup/archive";
import { encrypt } from "@/lib/backup/crypto";
import { prisma } from "@/lib/prisma";
import { createBackup, readStoredBackup } from "@/services/backup.service";
import { saveConsents } from "@/services/campaigns/consent.service";
import { runLoyaltyJobs } from "@/services/campaigns/scheduler.service";
import { post, reconcile } from "@/services/loyalty/ledger.service";
import { enroll } from "@/services/loyalty/membership.service";
import { restoreRequestSchema, runRestore, saveUploadPart, type Actor } from "@/services/restore.service";
import { OWNER_PASSWORD } from "./fixture";
import { loyaltyWorld, removeWorlds, type LoyaltyWorld } from "./loyalty-world";

const PASSWORD = "backup-pass-123";
const ids: string[] = [];
let w: LoyaltyWorld;
let actor: Actor;
let person: string;
let bytes: Uint8Array;
const consent = (changes: object) => prisma.$transaction((tx) => saveConsents(tx, { restaurantId: w.restaurantId, customerId: person, changes, source: "Test" }));
const granted = async (customerId = person) => (await prisma.marketingConsent.findMany({ where: { customerId, granted: true } })).map((c) => c.channel).sort();

async function upload(to: Actor, file: Uint8Array) {
  const uploadId = randomBytes(16).toString("hex");
  for (let i = 0; i * 1024 * 1024 < file.length; i++) await saveUploadPart(to.restaurantId, uploadId, i, file.subarray(i * 1024 * 1024, (i + 1) * 1024 * 1024));
  return uploadId;
}
const restore = async (to: Actor, file: Uint8Array, extra: object) => runRestore(to, restoreRequestSchema.parse({ uploadId: await upload(to, file), accountPassword: OWNER_PASSWORD, ...extra }));

before(async () => {
  process.env.AUTH_SECRET ||= "test-secret";
  w = await loyaltyWorld("lrestore");
  ids.push(w.restaurantId);
  const { restaurantId } = w;
  actor = { restaurantId, userId: w.userId, role: "OWNER" };
  person = await w.customer("Saved");
  await w.buy(person, 5000);
  await prisma.$transaction(async (tx) => {
    await enroll(tx, restaurantId, person, "STAFF");
    await post(tx, { restaurantId, customerId: person, type: "ADJUSTMENT", points: 50, key: "gift", reason: "Gift" });
  });
  await consent({ EMAIL: true, IN_APP: true });
  await prisma.automation.create({ data: { restaurantId, name: "Rule", trigger: "JOINED", conditions: {}, actions: [{ type: "AWARD_POINTS", points: 10 }], isActive: true } });
  const base = { restaurantId, audience: {}, channels: ["EMAIL"], content: { subject: "Hi", body: "Hi" }, createdByName: "Test" };
  await prisma.campaign.create({ data: { ...base, name: "Later", status: "SCHEDULED", scheduledAt: new Date(Date.now() - 60_000) } });
  const going = await prisma.campaign.create({ data: { ...base, name: "Going out", status: "PROCESSING", round: 1 } });
  await prisma.marketingMessage.create({ data: { restaurantId, customerId: person, key: "waiting", channel: "EMAIL", purpose: "MARKETING", subject: "Hi", body: "Hi", campaignId: going.id } });
  await prisma.loyaltyEvent.create({ data: { restaurantId, customerId: person, type: "JOINED", key: "open-event" } });
  bytes = await readStoredBackup(restaurantId, (await createBackup(restaurantId, { kind: "manual", format: "zip", includeFiles: false })).id);
});
after(() => removeWorlds(ids));

async function assertQuiet(restaurantId: string) {
  const campaigns = Object.fromEntries((await prisma.campaign.findMany({ where: { restaurantId } })).map((c) => [c.name, c.status]));
  assert.deepEqual(campaigns, { Later: "PAUSED", "Going out": "COMPLETED" });
  assert.equal(await prisma.automation.count({ where: { restaurantId, isActive: true } }), 0);
  const [entries, vouchers] = [await prisma.loyaltyEntry.count({ where: { restaurantId } }), await prisma.voucher.count({ where: { restaurantId } })];
  await runLoyaltyJobs(restaurantId, new Date(), { force: true });
  assert.equal(await prisma.marketingMessage.count({ where: { restaurantId, status: { not: "CANCELLED" } } }), 0, "nothing is sent again");
  assert.deepEqual([await prisma.loyaltyEntry.count({ where: { restaurantId } }), await prisma.voucher.count({ where: { restaurantId } })], [entries, vouchers], "nothing is given again");
  assert.deepEqual((await reconcile(restaurantId)).mismatches, []);
}

test("a complete restore brings points back without sending, giving or allowing anything again", async () => {
  await consent({ EMAIL: false });
  await prisma.$transaction((tx) => post(tx, { restaurantId: w.restaurantId, customerId: person, type: "ADJUSTMENT", points: -30, key: "later", reason: "After the backup" }));
  assert.equal(await w.points(person), 70);
  await restore(actor, bytes, { mode: "complete", confirmReplace: true });
  assert.equal(await w.points(person), 100);
  assert.deepEqual(await granted(), ["IN_APP"], "an email permission withdrawn since the backup stays withdrawn");
  await assertQuiet(w.restaurantId);
});

test("restoring the same backup twice into the same place changes no balance", async () => {
  await restore(actor, bytes, { mode: "merge" });
  await restore(actor, bytes, { mode: "merge" });
  assert.equal(await w.points(person), 100);
  assert.equal(await prisma.loyaltyEntry.count({ where: { customerId: person } }), 2);
  assert.deepEqual((await reconcile(w.restaurantId)).mismatches, []);
});

test("choosing only customers cannot leave a balance without a history", async () => {
  await prisma.$transaction((tx) => post(tx, { restaurantId: w.restaurantId, customerId: person, type: "ADJUSTMENT", points: 500, key: "extra", reason: "After the backup" }));
  await restore(actor, bytes, { mode: "selective", modules: ["customers"] });
  assert.deepEqual((await reconcile(w.restaurantId)).mismatches, []);
});

test("another account gets the history, a new card and no permissions", async () => {
  const target = await loyaltyWorld("lrestore-new");
  ids.push(target.restaurantId);
  await restore({ restaurantId: target.restaurantId, userId: target.userId, role: "OWNER" }, encrypt(bytes, PASSWORD), { password: PASSWORD, mode: "migrate", confirmMigration: true });
  const copy = await prisma.customer.findFirstOrThrow({ where: { restaurantId: target.restaurantId, name: "Saved" }, include: { membership: true, loyaltyEntries: true } });
  const original = await prisma.membership.findUniqueOrThrow({ where: { customerId: person } });
  assert.equal(copy.loyaltyPoints, 100);
  assert.equal(copy.loyaltyEntries.length, 2);
  assert.notEqual(copy.membership!.cardToken, original.cardToken);
  assert.deepEqual(await granted(copy.id), []);
  await assertQuiet(target.restaurantId);
});

test("a backup from before the loyalty tables still restores, and its balances open a new ledger", async () => {
  const { manifest, data } = parseBackup(bytes);
  const older = structuredClone(data);
  const counts = { ...manifest.counts };
  const news = ["LoyaltyProgram", "MembershipLevel", "Membership", "MembershipEvent", "LoyaltyEntry", "LoyaltyReward", "LoyaltyOffer", "LoyaltyPurchase", "Voucher", "OrderBenefit", "StampCard", "StampEvent", "Referral", "MarketingConsent", "MarketingConsentEvent", "CustomerSegment", "MessageTemplate", "Campaign", "Automation", "AutomationRun", "LoyaltyEvent", "MarketingMessage"] as const;
  for (const model of news) { delete older[model]; delete counts[model]; }
  const target = await loyaltyWorld("lrestore-old");
  ids.push(target.restaurantId);
  await restore({ restaurantId: target.restaurantId, userId: target.userId, role: "OWNER" }, encrypt(buildZip({ ...manifest, counts }, older, new Map()), PASSWORD), { password: PASSWORD, mode: "migrate", confirmMigration: true });
  const copy = await prisma.customer.findFirstOrThrow({ where: { restaurantId: target.restaurantId, name: "Saved" } });
  assert.equal(copy.loyaltyPoints, 100);
  assert.deepEqual((await reconcile(target.restaurantId)).mismatches, []);
});
