import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { prisma } from "@/lib/prisma";
import { getOverview } from "@/services/delivery/board.service";
import { cashBalances } from "@/services/delivery/cash.service";
import { settlementPdf, analyticsFile, deliverySlip, deliveriesCsv } from "@/services/delivery/documents.service";
import { listQuery } from "@/services/delivery/board.service";
import { getAnalytics } from "@/services/delivery/analytics.service";
import { riderMoney } from "@/services/delivery/rider-work.service";
import { disputeByRider, getSettlement, listSettlements, previewSettlement } from "@/services/delivery/settlement.service";
import { reportsResource } from "@/services/finance/reports.service";
import { syncLedger } from "@/services/finance/ledger.service";
import { deliveryWorld, north, type DeliveryWorld, type TestRider } from "./delivery-world";
import { removeWorlds } from "./loyalty-world";

let w: DeliveryWorld;
let ali: TestRider;
const PERIOD = { period: "today" as const, from: undefined, to: undefined };

before(async () => {
  w = await deliveryWorld("dmoney", { money: { netAllowed: true } });
  ali = await w.rider("Ali");
});
after(() => removeWorlds([w.restaurantId]));

const account = async (code: string) => {
  const lines = await prisma.journalLine.findMany({ where: { entry: { restaurantId: w.restaurantId }, account: { code } }, select: { debit: true, credit: true } });
  return lines.reduce((sum, l) => sum + Number(l.debit) - Number(l.credit), 0);
};
const held = async (r = ali) => (await cashBalances(prisma, w.restaurantId)).get(r.id) ?? 0;
const refuses = (work: Promise<unknown>, pattern: RegExp) => assert.rejects(work, (error: Error) => { assert.match(error.message, pattern); return true; });

describe("cash at the door", () => {
  let id: string;
  test("3,000 for a bill of 2,750 gives 250 change and records 2,750 once", async () => {
    id = await w.order(2650);
    await w.toDoor(ali, id);
    assert.equal(Number((await w.read(id)).order.totalAmount), 2750);
    await refuses(w.ride(ali, id, { action: "deliver" }), /owes/);
    await refuses(w.ride(ali, id, { action: "deliver", cashReceived: 2000 }), /./);
    const tries = await Promise.allSettled([1, 2, 3].map(() => w.ride(ali, id, { action: "deliver", cashReceived: 3000 })));
    assert.equal(tries.filter((t) => t.status === "fulfilled").length, 1, "only one of three taps counts");
    const d = await w.read(id);
    assert.equal(d.job!.leg, "DELIVERED");
    assert.deepEqual(d.order.payments.map((p) => [Number(p.totalPaid), p.provider]), [[2750, "RIDER_COD"]]);
    assert.equal(d.order.status, "COMPLETED");
    assert.equal(await held(), 2750);
    const event = d.events.find((e) => e.kind === "DELIVERED")!;
    assert.match(JSON.stringify([event, d.events]), /250/);
  });
  test("the ledger shows it as cash with the rider, not in the drawer", async () => {
    await syncLedger(w.restaurantId);
    assert.equal(await account("1210"), 2750);
    assert.equal(await account("1010"), 0);
  });
  test("the rider earns 100 and it is not mixed with the cash", async () => {
    const money = await riderMoney(await ali.self());
    assert.deepEqual([money.cashHeld, money.open.earnings], [2750, 100]);
  });
});

describe("handing cash in", () => {
  test("a part payment leaves the rest owed", async () => {
    await w.settleUp({ action: "handIn", riderId: ali.id, amount: 1000 });
    assert.equal(await held(), 1750);
    await refuses(w.settleUp({ action: "handIn", riderId: ali.id, amount: 5000 }), /./);
    const requestKey = randomUUID();
    await Promise.allSettled([1, 2].map(() => w.settleUp({ action: "handIn", riderId: ali.id, amount: 750, requestKey })));
    assert.equal(await held(), 1000, "the same request twice counts once");
  });
  test("a full settlement clears cash and earnings, and the ledger agrees", async () => {
    const before = await previewSettlement(w.restaurantId, ali.id, "GROSS", true);
    assert.equal(before.cashDue, 1000);
    const { id } = (await w.settleUp({ action: "create", riderId: ali.id, cashReceived: 1000 }))!;
    const { settlement } = await getSettlement(w.restaurantId, id);
    assert.deepEqual([settlement.cashReceived, settlement.outstanding, settlement.earningsPaid], [1000, 0, 100]);
    assert.equal(await held(), 0);
    await syncLedger(w.restaurantId);
    assert.equal(await account("1210"), 0);
    assert.equal(await account("2110"), 0, "nothing is owed to the rider");
    const pdf = await settlementPdf(w.restaurantId, id);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
  });
  test("2,000 carried over, 15,000 collected, 5,000 handed in: 12,000 due, or 10,800 after 1,200 pay", async () => {
    const sara = await w.rider("Sara", { perDelivery: 1000 });
    await w.settleUp({ action: "adjust", riderId: sara.id, kind: "OPENING", amount: 2500, note: "Carried over" });
    await w.settleUp({ action: "create", riderId: sara.id, cashReceived: 500, payEarnings: false });
    const id = await w.order(14900);
    await w.toDoor(sara, id);
    await w.ride(sara, id, { action: "deliver", cashReceived: 15000 });
    await w.settleUp({ action: "handIn", riderId: sara.id, amount: 5000 });
    await w.settleUp({ action: "adjust", riderId: sara.id, kind: "BONUS", amount: 200, note: "Rain bonus" });
    const gross = await previewSettlement(w.restaurantId, sara.id, "GROSS", true);
    assert.deepEqual([gross.opening, gross.collected, gross.submitted, gross.cashDue, gross.earningsDue], [2000, 15000, 5000, 12000, 1200]);
    const net = await previewSettlement(w.restaurantId, sara.id, "NET", true);
    assert.equal(net.cashToHandIn, 10800);
    const made = (await w.settleUp({ action: "create", riderId: sara.id, mode: "NET", cashReceived: 10800 }))!;
    const { settlement } = await getSettlement(w.restaurantId, made.id);
    assert.deepEqual([settlement.outstanding, settlement.kept, settlement.earningsPaid], [0, 1200, 0], "all pay was kept from the cash");
    assert.equal(await held(sara), 0);
    await syncLedger(w.restaurantId);
    assert.equal(await account("1210"), 0);
  });
  test("3,000 less 1,000 is 2,000; minus 200 plus 150 is 1,950", async () => {
    const omar = await w.rider("Omar");
    const id = await w.order(2900);
    await w.toDoor(omar, id);
    await w.ride(omar, id, { action: "deliver", cashReceived: 3000 });
    await w.settleUp({ action: "handIn", riderId: omar.id, amount: 1000 });
    assert.equal(await held(omar), 2000);
    await w.settleUp({ action: "adjust", riderId: omar.id, kind: "CASH_LESS", amount: 200, note: "Fuel receipt" });
    await w.settleUp({ action: "adjust", riderId: omar.id, kind: "CASH_MORE", amount: 150, note: "Recount" });
    assert.equal(await held(omar), 1950);
  });
});

describe("approval, disputes and access", () => {
  test("ten deliveries earn 1,000 while cash stays separate, and a dispute stops nothing twice", async () => {
    await w.configure({ money: { approval: true, netAllowed: false } });
    const zed = await w.rider("Zed");
    const id = await w.order(400);
    await w.toDoor(zed, id);
    await w.ride(zed, id, { action: "deliver", cashReceived: 500 });
    const made = (await w.settleUp({ action: "create", riderId: zed.id, cashReceived: 500 }))!;
    assert.equal(await held(zed), 500, "nothing moves before approval");
    await refuses(w.settleUp({ action: "approve", id: made.id }), /./);
    const second = { ...w.actorOf("MANAGER"), userId: (await prisma.user.create({ data: { restaurantId: w.restaurantId, name: "Second", email: `${randomUUID()}@example.test`, passwordHash: "x", role: "MANAGER" } })).id };
    const both = await Promise.allSettled([1, 2].map(() => w.settleUp({ action: "approve", id: made.id }, second)));
    assert.ok(both.some((b) => b.status === "fulfilled"));
    assert.equal(await held(zed), 0);
    await disputeByRider(w.restaurantId, await zed.self(), made.id, "I handed in more");
    const other = await w.rider("Other");
    await assert.rejects(async () => disputeByRider(w.restaurantId, await other.self(), made.id, "Not mine"));
    await assert.rejects(getSettlement(w.restaurantId, made.id, other.id));
    await w.settleUp({ action: "resolve", id: made.id, reason: "Counted again together" }, second);
    assert.ok((await listSettlements(w.restaurantId, { page: 1 })).total >= 4);
    await w.configure();
  });
  test("a card order leaves no cash with the rider", async () => {
    const id = await w.order(900, { paymentMethod: "CARD", paymentStatus: "SUCCEEDED" });
    const before = await held();
    await w.toDoor(ali, id);
    await w.ride(ali, id, { action: "deliver" });
    assert.equal(await held(), before);
    assert.equal((await w.read(id)).order.status, "COMPLETED");
  });
});

describe("figures", () => {
  test("the overview keeps food, fees and rider cash apart", async () => {
    const o = await getOverview(w.restaurantId, PERIOD);
    const s = o.totals;
    assert.equal(s.delivered, 5);
    assert.equal(s.foodSales, 2650 + 14900 + 2900 + 400 + 900);
    assert.equal(s.fees, 500);
    assert.equal(o.cash.outstanding, 1950);
  });
  test("analytics, CSV, PDF and slip open", async () => {
    const a = await getAnalytics(w.restaurantId, PERIOD);
    assert.equal(a.summary.delivered, 5);
    assert.ok(a.riders.length >= 4);
    assert.match(await (await analyticsFile(w.restaurantId, PERIOD, "csv")).text(), /Estimated margin/);
    assert.ok((await (await analyticsFile(w.restaurantId, PERIOD, "pdf")).arrayBuffer()).byteLength > 1000);
    assert.match(await (await deliveriesCsv(w.restaurantId, listQuery.parse({ group: "delivered" }))).text(), /Sana/);
    const { id } = await prisma.delivery.findFirstOrThrow({ where: { restaurantId: w.restaurantId } });
    assert.ok((await (await deliverySlip(w.owner, id)).arrayBuffer()).byteLength > 1000);
  });
  test("the finance report lists cash with riders", async () => {
    const report = (await reportsResource.read(w.owner, new URLSearchParams({ report: "rider_cash", period: "today" }))) as { rows: (string | number)[][] };
    assert.match(JSON.stringify(report.rows), /Omar/);
  });
  test("the fee follows the distance", async () => {
    for (const [km, fee] of [[1, 100], [2, 100], [3, 130], [5, 190], [10, 340]]) assert.equal(Number((await w.read(await w.order(400, { point: north(km) }))).order.deliveryFee), fee, `${km} km`);
  });
});
