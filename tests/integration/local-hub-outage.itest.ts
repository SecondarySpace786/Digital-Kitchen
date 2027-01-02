import { endWorlds, world, type World } from "./hub-world";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { assertReachableForGuests, assertReachableForOnlineOrders, delayedOrders, isConfirmationLate, saveOutageSettings, type OutagePolicy } from "@/services/local-hub/outage.service";

/** What guests are told while the restaurant cannot see their orders. */
let a: World, without: World;
/** The answer is kept for some seconds. A test does not want to wait for that. */
const forget = () => (globalThis as unknown as { tableosCache: Map<string, unknown> }).tableosCache.clear();
const silentFor = (minutes: number, health: object = {}) => prisma.localHub.updateMany({ where: { activeFor: a.id }, data: { lastSeenAt: new Date(Date.now() - minutes * 60_000), health } });
const policy = async (outagePolicy: OutagePolicy) => { await saveOutageSettings(a.owner, { outagePolicy, outageMinutes: 5 }); forget(); };
const refused = (error: unknown) => error instanceof AppError && error.code === "RESTAURANT_OFFLINE" && error.statusCode === 503;

before(async () => {
  [a, without] = [await world("hub-outage"), await world("hub-none")];
  await prisma.localHub.create({ data: { restaurantId: a.id, activeFor: a.id, name: "Hub", tokenHash: randomUUID(), certificate: "-", fingerprint: "-", version: "1.0.0", addresses: [], port: 7443, pairedByName: "Owner" } });
});
beforeEach(() => forget());
after(() => endWorlds([a, without]));

test("pausing stops new orders only while the Hub is silent", async () => {
  await policy("PAUSE");
  await silentFor(1);
  await assertReachableForOnlineOrders(a.id);
  await silentFor(10);
  forget();
  await assert.rejects(assertReachableForOnlineOrders(a.id), refused);
  await assert.rejects(assertReachableForGuests(a.id), refused);
});
test("a closed restaurant is not an outage", async () => {
  await policy("PAUSE");
  await silentFor(60, { resting: true });
  await assertReachableForOnlineOrders(a.id);
});
test("confirming later takes the order and says so", async () => {
  await policy("CONFIRM");
  await silentFor(10);
  await assertReachableForOnlineOrders(a.id);
  assert.equal(await isConfirmationLate(a.id), true);
  await policy("CONTINUE");
  assert.equal(await isConfirmationLate(a.id), false);
});
test("orders from the time of the outage are listed for the manager", async () => {
  await policy("CONTINUE");
  await silentFor(10);
  await prisma.order.create({ data: { restaurantId: a.id, orderNumber: `T-${randomUUID().slice(0, 6)}`, orderType: "DELIVERY", status: "PENDING_APPROVAL", subtotal: 500, totalAmount: 500, createdAt: new Date(Date.now() - 6 * 60_000) } as never });
  assert.equal((await delayedOrders(a.id, 2)).length, 1);
});
test("restaurants without a Hub notice nothing", async () => {
  await assertReachableForOnlineOrders(without.id);
  await assertReachableForGuests(without.id);
  assert.equal(await isConfirmationLate(without.id), false);
});
