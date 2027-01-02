import "./env";
import assert from "node:assert/strict";
import test, { before } from "node:test";
import { isDemoRestaurant } from "@/lib/demo/sandbox";
import { prisma } from "@/lib/prisma";
import { deleteDemo, generateDemo, generateNetwork, generateSchema, resetDemo } from "@/services/demo/generate.service";
import { demoOwner } from "@/services/demo/network.service";
import { runScenario } from "@/services/demo/scenarios";
import { createWorkspace, demoScope, organizationOf, workspaceOf } from "@/services/demo/workspace.service";
import { balances, syncLedger } from "@/services/finance/ledger.service";
import { RESOURCES } from "@/services/organization";

let mainId: string;
let ownerId: string;
let organizationId: string;
const branchOf = (code: string) => prisma.branch.findFirstOrThrow({ where: { organizationId, code } });
const healthRows = async () => {
  const actor = await demoOwner(mainId);
  return ((await RESOURCES.health.read(actor, new URLSearchParams())) as { rows: { code: string; state: string; simulated: boolean; outOfStock: number; complaints: number }[] }).rows;
};

before(async () => {
  const owner = await prisma.user.create({ data: { name: "Network owner", email: `demo-network-${Date.now()}@example.invalid`, passwordHash: "x", role: "OWNER" } });
  ownerId = owner.id;
  mainId = (await createWorkspace(owner.id)).restaurantId;
  await generateDemo(mainId, generateSchema.parse({ preset: "small", range: "30d" }));
  const started = Date.now();
  await generateNetwork(mainId);
  console.log(`network: ${Date.now() - started} ms`);
  organizationId = (await organizationOf(mainId))!;
});

test("the demo has five branches and a warehouse that belong to one practice organization", async () => {
  const branches = await prisma.branch.findMany({ where: { organizationId }, orderBy: { code: "asc" }, include: { restaurant: { select: { name: true } } } });
  assert.deepEqual(branches.map((b) => b.code), ["GJT-01", "GRW-01", "ISB-01", "LHR-01", "SKT-01", "WH-01"]);
  for (const { restaurantId } of branches) {
    assert.ok(await isDemoRestaurant(restaurantId), "messages of every demo branch are held back");
    assert.equal((await workspaceOf(restaurantId))!.restaurantId, mainId, "every branch leads back to the main workspace");
  }
  const orders = await prisma.order.groupBy({ by: ["restaurantId"], where: { restaurantId: { in: branches.map((b) => b.restaurantId) } }, _count: true });
  assert.equal(orders.length, 5, "the warehouse sells nothing");
  assert.equal(await prisma.demoWorkspace.count({ where: { ownerId } }), 1);
});

test("stock, orders, money and guests connect the branches", async () => {
  const statuses = (await prisma.stockTransfer.groupBy({ by: ["status"], where: { organizationId } })).map((t) => t.status).sort();
  assert.deepEqual(statuses, ["COMPLETED", "DISPUTED", "PARTIALLY_RECEIVED", "REQUESTED"]);
  assert.ok(await prisma.purchaseRequest.count({ where: { organizationId } }) === 3);
  assert.ok(await prisma.branchFundsTransfer.count({ where: { organizationId } }) === 2);
  const shared = await prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM (SELECT "organizationCustomerId" FROM "OrganizationCustomerLink" l JOIN "OrganizationCustomer" p ON p.id = l."organizationCustomerId" WHERE p."organizationId" = ${organizationId} GROUP BY 1 HAVING COUNT(*) > 1) x`;
  assert.ok(shared[0].n >= 10, `${shared[0].n} guests visit several branches`);
  let between = 0;
  for (const { restaurantId } of await prisma.branch.findMany({ where: { organizationId } })) {
    await syncLedger(restaurantId);
    const books = await balances(restaurantId);
    assert.ok(Math.abs(books.reduce((sum, b) => sum + b.debit - b.credit, 0)) < 0.01, "the books of each branch balance");
    between += books.filter((b) => b.code === "1250").reduce((sum, b) => sum + b.debit - b.credit, 0);
  }
  const travelling = await prisma.stockTransferItem.findMany({ where: { transfer: { organizationId, status: { in: ["PARTIALLY_RECEIVED", "DISPUTED"] } } } });
  const open = travelling.reduce((sum, l) => sum + (Number(l.dispatched) - Number(l.received) - Number(l.damaged) - Number(l.missing)) * Number(l.unitCost), 0);
  const loss = travelling.reduce((sum, l) => sum + (Number(l.damaged) + Number(l.missing)) * Number(l.unitCost), 0);
  assert.ok(Math.abs(between) <= open + loss + 1, `accounts between branches differ only by goods on the way: ${between} against ${open} and ${loss}`);
});

test("branch situations are simulated and say so", async () => {
  const at = async (code: string) => (await healthRows()).find((r) => r.code === code)!;
  assert.ok((await healthRows()).every((r) => r.simulated));
  assert.equal((await at("ISB-01")).state, "PENDING");
  await runScenario(mainId, "branch-outage");
  const outage = await at("SKT-01");
  assert.notEqual(outage.state, "ONLINE");
  assert.ok(await prisma.organizationAlert.count({ where: { organizationId, kind: "HUB", endedAt: null } }));
  await runScenario(mainId, "branch-back");
  assert.equal(await prisma.organizationAlert.count({ where: { organizationId, branchId: (await branchOf("SKT-01")).restaurantId, kind: "HUB", endedAt: null } }), 0);
  const before = await at("LHR-01"), complaints = (await at("ISB-01")).complaints;
  await runScenario(mainId, "branch-shortage");
  assert.ok((await at("LHR-01")).outOfStock > before.outOfStock);
  await runScenario(mainId, "branch-complaints");
  assert.equal((await at("ISB-01")).complaints, complaints + 6);
  const { restaurantId } = await branchOf("GRW-01"), sold = await prisma.order.count({ where: { restaurantId } });
  await runScenario(mainId, "branch-ranking");
  assert.ok(await prisma.order.count({ where: { restaurantId } }) >= sold + 50);
  const transfers = await prisma.stockTransfer.count({ where: { organizationId } });
  await runScenario(mainId, "transfer-approval");
  await runScenario(mainId, "transfer-partial");
  assert.equal(await prisma.stockTransfer.count({ where: { organizationId } }), transfers + 2);
});

test("a branch added to the demo by hand is practice too", async () => {
  const { id } = (await RESOURCES.branches.actions!.create.run(await demoOwner(mainId), { name: "Hand-made Branch", code: "HND-01", timezone: "Asia/Karachi", taxRate: 0, serviceChargeRate: 0 })) as { id: string };
  assert.ok(await isDemoRestaurant(id));
  assert.equal((await workspaceOf(id))!.restaurantId, mainId);
});

test("the real owner keeps the way back from any demo branch", async () => {
  const { restaurantId } = await branchOf("LHR-01");
  const owner = await prisma.user.findFirstOrThrow({ where: { restaurantId, role: "OWNER" } });
  assert.equal((await demoScope({ userId: owner.id, restaurantId, role: "OWNER" } as Parameters<typeof demoScope>[0])).workspace!.restaurantId, mainId);
});

test("a reset and a deletion take the branches with them and nothing else", async () => {
  const branches = (await prisma.branch.findMany({ where: { organizationId } })).map((b) => b.restaurantId);
  const others = await prisma.restaurant.count({ where: { id: { notIn: branches } } });
  await resetDemo(mainId);
  assert.equal(await prisma.branch.count({ where: { organizationId } }), 1);
  assert.equal(await prisma.restaurant.count({ where: { id: { in: branches } } }), 1);
  assert.equal(await prisma.stockTransfer.count({ where: { organizationId } }), 0);
  await deleteDemo(mainId);
  assert.equal(await prisma.organization.count({ where: { id: organizationId } }), 0);
  assert.equal(await prisma.demoWorkspace.count({ where: { ownerId: { startsWith: ownerId } } }), 0);
  assert.equal(await prisma.restaurant.count({ where: { id: { notIn: branches } } }), others);
});
