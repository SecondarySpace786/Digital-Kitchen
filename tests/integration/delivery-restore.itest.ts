import "./env";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { encrypt } from "@/lib/backup/crypto";
import { prisma } from "@/lib/prisma";
import { createBackup, readStoredBackup } from "@/services/backup.service";
import { cashBalances } from "@/services/delivery/cash.service";
import { expireOffers } from "@/services/delivery/dispatch.service";
import { positionInput, recordPosition } from "@/services/delivery/location.service";
import { balances, syncLedger } from "@/services/finance/ledger.service";
import { restoreRequestSchema, runRestore, saveUploadPart, type Actor } from "@/services/restore.service";
import { deliveryWorld, north, type DeliveryWorld, type TestRider } from "./delivery-world";
import { OWNER_PASSWORD } from "./fixture";
import { loyaltyWorld, removeWorlds } from "./loyalty-world";

const PASSWORD = "backup-pass-123";
const ids: string[] = [];
let w: DeliveryWorld;
let rider: TestRider;
let other: TestRider;
let actor: Actor;
let bytes: Uint8Array;
let [done, riding, offered, settlementId] = ["", "", "", ""];

async function restore(to: Actor, file: Uint8Array, extra: object) {
  const uploadId = randomBytes(16).toString("hex");
  for (let i = 0; i * 1024 * 1024 < file.length; i++) await saveUploadPart(to.restaurantId, uploadId, i, file.subarray(i * 1024 * 1024, (i + 1) * 1024 * 1024));
  return runRestore(to, restoreRequestSchema.parse({ uploadId, accountPassword: OWNER_PASSWORD, ...extra }));
}
const held = async (restaurantId: string) => [...(await cashBalances(prisma, restaurantId)).values()].reduce((a, b) => a + b, 0);
const inBooks = async (restaurantId: string, code: string) => { await syncLedger(restaurantId); const row = (await balances(restaurantId)).find((b) => b.code === code)!; return Math.abs(row.debit - row.credit); };

before(async () => {
  w = await deliveryWorld("drestore", { money: { approval: true } });
  ids.push(w.restaurantId);
  actor = { restaurantId: w.restaurantId, userId: w.userId, role: "OWNER" };
  rider = await w.rider("Saved Rider");
  other = await w.rider("Other Rider");
  done = await w.order(1000);
  await w.toDoor(rider, done);
  await w.ride(rider, done, { action: "deliver", cashReceived: 2000 });
  riding = await w.order(600);
  await w.toDoor(rider, riding);
  await recordPosition(await rider.self(), positionInput.parse({ ...north(0.5), accuracy: 10, at: Date.now() }));
  offered = await w.order(400);
  await w.staff(offered, { action: "assign", riderId: other.id });
  await prisma.deliveryAssignment.updateMany({ where: { deliveryId: offered }, data: { respondBy: new Date(Date.now() - 1000) } });
  const cashier = { ...w.owner, role: "CASHIER" as const, userId: rider.userId, permissions: w.owner.permissions };
  settlementId = (await w.settleUp({ action: "create", riderId: rider.id, cashReceived: 1100 }, cashier) as { id: string }).id;
  bytes = await readStoredBackup(w.restaurantId, (await createBackup(w.restaurantId, { kind: "manual", format: "zip", includeFiles: false })).id);
});
after(() => removeWorlds(ids));

test("live positions and delivery codes are not in the file", () => {
  const text = Buffer.from(bytes).toString("latin1");
  for (const model of ["RiderLocation", "DeliveryTrackPoint", "DeliveryCode", "DemoRides"]) assert.ok(!text.includes(`"${model}"`), model);
});

test("a complete restore does not reopen a finished trip or a settled account", async () => {
  await w.ride(rider, riding, { action: "deliver", cashReceived: 700 });
  await w.settleUp({ action: "approve", id: settlementId });
  await restore(actor, bytes, { mode: "complete", confirmReplace: true });
  const [trip, settlement, riders] = [await w.read(riding), await prisma.riderSettlement.findUniqueOrThrow({ where: { id: settlementId } }), await prisma.riderProfile.findMany({ where: { restaurantId: w.restaurantId } })];
  assert.deepEqual([trip.status, trip.job!.leg, !!trip.job!.closedAt], ["DELIVERED", "DELIVERED", true]);
  assert.equal(settlement.status, "COMPLETED");
  assert.ok(riders.every((r) => r.status === "OFFLINE" && r.sharingSince === null));
  assert.equal(await prisma.riderLocation.count({ where: { restaurantId: w.restaurantId } }), 0);
  assert.equal((await w.read(done)).order.payments.length, 1);
});

test("an old offer runs out instead of waiting for an answer", async () => {
  await expireOffers(w.restaurantId);
  assert.equal((await w.read(offered)).riderId, null);
});

test("restoring twice adds no cash, earning or settlement", async () => {
  const count = async () => Promise.all([prisma.riderCash.count({ where: { restaurantId: w.restaurantId } }), prisma.riderEarning.count({ where: { restaurantId: w.restaurantId } }), prisma.riderSettlement.count({ where: { restaurantId: w.restaurantId } }), held(w.restaurantId)]);
  await restore(actor, bytes, { mode: "merge" });
  const once = await count();
  await restore(actor, bytes, { mode: "merge" });
  assert.deepEqual(await count(), once);
  assert.equal(await inBooks(w.restaurantId, "1210"), await held(w.restaurantId));
});

test("another account gets the trips and the cash history with its own ids", async () => {
  const target = await loyaltyWorld("drestore-new");
  ids.push(target.restaurantId);
  await restore({ restaurantId: target.restaurantId, userId: target.userId, role: "OWNER" }, encrypt(bytes, PASSWORD), { password: PASSWORD, mode: "migrate", confirmMigration: true });
  const cash = await prisma.riderCash.findMany({ where: { restaurantId: target.restaurantId, kind: "COLLECTED" }, include: { rider: true } });
  assert.equal(cash.length, 1);
  assert.equal(cash[0].rider.restaurantId, target.restaurantId);
  const copy = await prisma.delivery.findUniqueOrThrow({ where: { id: cash[0].deliveryId! }, include: { job: true } });
  assert.equal(copy.restaurantId, target.restaurantId);
  assert.equal(copy.job!.leg, "DELIVERED");
  assert.equal(cash[0].key, `COD:${copy.id}`);
  assert.equal(await inBooks(target.restaurantId, "1210"), await held(target.restaurantId));
});
