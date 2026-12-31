import "./env";
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { straightKm } from "@/lib/delivery/geo";
import { DEMO_PICKUP } from "@/lib/demo/rides";
import { prisma } from "@/lib/prisma";
import { getLiveMap, getOverview, listDeliveries, listQuery } from "@/services/delivery/board.service";
import { cashBalances } from "@/services/delivery/cash.service";
import { getTracking } from "@/services/delivery/tracking.service";
import { balances, syncLedger } from "@/services/finance/ledger.service";
import { generateDemo, generateSchema, resetDemo } from "@/services/demo/generate.service";
import { runScenario } from "@/services/demo/scenarios";
import { simulationSchema, startSimulation, tickSimulation } from "@/services/demo/simulation.service";
import { createWorkspace } from "@/services/demo/workspace.service";

let restaurantId: string;
let ownerId: string;
before(async () => {
  const owner = await prisma.user.create({ data: { name: "Demo test owner", email: `demo-delivery-${Date.now()}@example.invalid`, passwordHash: "x", role: "OWNER" } });
  ownerId = owner.id;
  restaurantId = (await createWorkspace(owner.id)).restaurantId;
  await generateDemo(restaurantId, generateSchema.parse({ preset: "small", range: "30d" }));
});
after(async () => { await resetDemo(restaurantId); });

const run = (id: string) => runScenario(restaurantId, id);
const newest = () => prisma.delivery.findFirstOrThrow({ where: { restaurantId }, orderBy: { createdAt: "desc" }, include: { job: true, order: { include: { payments: true } }, rider: { include: { location: true } }, assignments: true } });

/** Money riders hold and pay they are owed must match the books exactly. */
async function booksMatch() {
  await syncLedger(restaurantId);
  const books = new Map((await balances(restaurantId)).map((b) => [b.code, b.debit - b.credit]));
  const held = [...(await cashBalances(prisma, restaurantId)).values()].reduce((a, b) => a + b, 0);
  const earned = await prisma.riderEarning.groupBy({ by: ["kind"], where: { restaurantId, status: "PENDING" }, _sum: { amount: true } });
  const owed = earned.reduce((sum, e) => sum + Number(e._sum.amount) * (e.kind === "DEDUCTION" ? -1 : 1), 0);
  assert.equal(Math.round(Math.abs(books.get("1210") ?? 0)), Math.round(held), "cash with riders");
  assert.equal(Math.round(Math.abs(books.get("2110") ?? 0)), Math.round(owed), "rider pay owed");
}

test("the generated week is connected: zones, riders, trips, cash, settlements and books", async () => {
  const [zones, riders, unlinked, jobs, deliveries, settlements] = await Promise.all([
    prisma.deliveryZone.count({ where: { restaurantId } }), prisma.riderProfile.findMany({ where: { restaurantId }, include: { user: true } }), prisma.riderProfile.count({ where: { restaurantId, userId: null } }),
    prisma.deliveryJob.count({ where: { restaurantId } }), prisma.delivery.count({ where: { restaurantId } }), prisma.riderSettlement.findMany({ where: { restaurantId } }),
  ]);
  assert.deepEqual([zones, riders.length, unlinked, jobs], [4, 6, 0, deliveries]);
  assert.ok(riders.every((r) => r.user?.role === "RIDER" && r.user.restaurantId === restaurantId));
  assert.ok(settlements.some((s) => s.status === "COMPLETED"));
  const overview = await getOverview(restaurantId, { period: "this_month" });
  assert.ok(JSON.stringify(overview).length > 200);
  assert.ok((await listDeliveries(restaurantId, listQuery.parse({ group: "all" }))).rows.length > 0);
  await booksMatch();
});

test("the controls walk one order from the kitchen to a settlement", async () => {
  await run("dl-create");
  const { id } = await newest();
  const now = async () => prisma.delivery.findUniqueOrThrow({ where: { id }, include: { job: true, order: { include: { payments: true } }, rider: { include: { location: true } }, assignments: true } });
  const step = async (control: string) => { await run(control); const d = await now(); return [d.order.status, d.job!.riderStep, d.job!.leg]; };
  assert.deepEqual(await step("dl-approve"), ["APPROVED", "NONE", "WAITING"]);
  assert.deepEqual(await step("dl-prepare"), ["PREPARING", "NONE", "WAITING"]);
  assert.deepEqual(await step("dl-assign"), ["PREPARING", "OFFERED", "WAITING"]);
  assert.deepEqual(await step("dl-reject"), ["PREPARING", "NONE", "WAITING"]);
  assert.deepEqual(await step("dl-assign"), ["PREPARING", "OFFERED", "WAITING"]);
  assert.deepEqual(await step("dl-accept"), ["PREPARING", "ACCEPTED", "WAITING"]);
  assert.deepEqual(await step("dl-ready"), ["READY", "ACCEPTED", "WAITING"]);
  assert.deepEqual((await step("dl-pickup")).slice(2), ["ON_THE_WAY"]);

  const spot = async () => (await now()).rider!.location!;
  const first = await spot();
  assert.equal(first.source, "DEMO");
  await run("dl-move");
  const second = await spot();
  assert.ok(straightKm(second, DEMO_PICKUP) > straightKm(first, DEMO_PICKUP), "the rider moves away from the restaurant");
  const { orderId } = await now();
  const seen = await getTracking(orderId);
  assert.ok(seen.position && Math.abs(seen.position.lat - second.lat) < 1e-4, "the customer sees the same place as the owner");
  assert.equal(seen.position.demo, true);
  const onMap = (await getLiveMap(restaurantId)).riders.find((r) => r.name === seen.rider!.name && r.spot);
  assert.ok(onMap);

  const eta = (await now()).job!.etaTo!;
  await run("dl-delay");
  assert.ok((await now()).job!.etaTo! > eta);
  await run("dl-gps-lost");
  assert.equal((await getTracking(orderId)).position?.fresh ?? false, false);
  assert.deepEqual((await step("dl-arrive")).slice(2), ["ARRIVING"]);
  await run("dl-otp");
  assert.equal((await prisma.deliveryCode.findUniqueOrThrow({ where: { deliveryId: id } })).attempts, 1);
  await run("dl-cod");
  const done = await now();
  assert.deepEqual([done.job!.leg, done.order.status, done.order.payments[0].provider], ["DELIVERED", "COMPLETED", "RIDER_COD"]);
  assert.equal((await getTracking(orderId)).position, null);
  await booksMatch();

  const open = () => prisma.riderSettlement.count({ where: { restaurantId, status: "PENDING" } });
  while (await open()) await run("dl-cash");
  const waiting = await open();
  await run("dl-settle");
  assert.equal(await prisma.riderSettlement.count({ where: { restaurantId, status: "PENDING" } }), waiting + 1);
  await run("dl-cash");
  assert.equal(await prisma.riderSettlement.count({ where: { restaurantId, status: "PENDING" } }), waiting);
  await booksMatch();
});

test("a failed delivery comes back, and a normal one completes with the code", async () => {
  await run("dl-pickup");
  await run("dl-fail");
  await run("dl-return");
  assert.ok(await prisma.deliveryJob.count({ where: { restaurantId, leg: "RETURNED", closedAt: null } }));
  await run("dl-pickup");
  const before = await prisma.deliveryJob.count({ where: { restaurantId, leg: "DELIVERED" } });
  await run("dl-complete");
  assert.equal(await prisma.deliveryJob.count({ where: { restaurantId, leg: "DELIVERED" } }), before + 1);
});

test("the live simulation moves riders and keeps to deliveries", async () => {
  await run("dl-pickup");
  const others = () => prisma.order.count({ where: { restaurantId, orderType: { not: "DELIVERY" } } });
  const [orders, spots] = [await others(), new Set<string>()];
  await startSimulation(restaurantId, simulationSchema.parse({ speed: "custom", intervalMs: 1000, deliveriesOnly: true }));
  for (let i = 0; i < 4; i++) {
    await prisma.demoWorkspace.update({ where: { restaurantId }, data: { nextTickAt: new Date(0) } });
    const tick = await tickSimulation(restaurantId);
    assert.equal(tick.status, "RUNNING");
    for (const l of await prisma.riderLocation.findMany({ where: { restaurantId } })) spots.add(`${l.lat},${l.lng}`);
  }
  assert.ok(spots.size >= 3, `only ${spots.size} positions`);
  assert.equal(await others(), orders);
  assert.equal(await prisma.riderLocation.count({ where: { restaurantId, source: { not: "DEMO" } } }), 0);
});

test("the simulation soon puts a rider on the road", async () => {
  for (const id of ["dl-create", "dl-create", "dl-create"]) await run(id);
  await prisma.deliveryJob.updateMany({ where: { restaurantId, leg: { not: "WAITING" } }, data: { closedAt: new Date() } });
  await startSimulation(restaurantId, simulationSchema.parse({ speed: "custom", intervalMs: 1000, deliveriesOnly: true }));
  let steps = 0;
  while (!(await prisma.deliveryJob.count({ where: { restaurantId, closedAt: null, leg: "ON_THE_WAY" } }))) {
    assert.ok(++steps <= 20, "nobody left after 20 steps");
    await prisma.demoWorkspace.update({ where: { restaurantId }, data: { nextTickAt: new Date(0) } });
    await tickSimulation(restaurantId);
  }
});

test("a reset clears the simulation and leaves nobody's data behind", async () => {
  await resetDemo(restaurantId);
  const where = { restaurantId };
  assert.deepEqual(await Promise.all([prisma.delivery.count({ where }), prisma.riderLocation.count({ where }), prisma.riderCash.count({ where }), prisma.demoRides.count({ where }), prisma.deliveryZone.count({ where })]), [0, 0, 0, 0, 0]);
  assert.ok(await prisma.user.count({ where: { id: ownerId } }));
});
