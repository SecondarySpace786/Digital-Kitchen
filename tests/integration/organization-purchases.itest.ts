import "./env";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { prisma } from "@/lib/prisma";
import type { OrgActor } from "@/services/organization/context";
import { act, addBranch, addPerson, clearOrgs, createOrg, inventoryResources, read, signIn } from "./organization-world";

let owner: OrgActor, gujrat: string, lahore: string, islamabad: string, warehouse: string, supplierId: string;
const chickenIn = new Map<string, string>();
type Purchases = { rows: { id: string; status: string; steps: string[] }[]; allocations: { number: string; items: { ordered: number; received: number; parts: { branch: string; quantity: number; handedOn: boolean }[] }[] }[]; suppliers: { id: string; name: string; bought: number; owed: number; branches: unknown[] }[]; costs: { name: string; unit: string; average: number; places: { branch: string; price: number; extra: number }[] }[] };
const page = (actor = owner) => read<Purchases>(actor, "purchases");
const ask = async (branchId: string, kilograms: number, actor = owner) => (await act<{ id: string }>(actor, "purchases", "request", { branchId, items: [{ ingredientId: chickenIn.get(branchId)!, quantity: kilograms * 1000 }] })).id;
const approve = (id: string) => act(owner, "purchases", "decide", { id, approve: true });
const buy = (requestIds: string[], price = 800) => prisma.purchaseRequestItem.findFirstOrThrow({ where: { requestId: requestIds[0] } }).then((item) => act<{ id: string; lines: { quantity: number; parts: { branchId: string; quantity: number }[] }[] }>(owner, "purchases", "order", { requestIds, buyerId: warehouse, supplierId, prices: [{ itemId: item.id, price }] }));
const receive = async (purchaseId: string, kilograms: number) => {
  const line = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { purchaseOrderId: purchaseId } });
  await inventoryResources.purchases(warehouse, owner, "receive", { id: purchaseId, items: [{ itemId: line.id, received: kilograms }] });
};
const onHand = async (branchId: string) => Number((await prisma.ingredientBatch.aggregate({ where: { restaurantId: branchId }, _sum: { remaining: true } }))._sum.remaining ?? 0);

before(async () => {
  const made = await createOrg("purchases");
  gujrat = made.restaurant.id;
  owner = made.actor;
  lahore = await addBranch(owner, "Lahore DHA", "LHR");
  islamabad = await addBranch(owner, "Islamabad", "ISB");
  warehouse = await addBranch(owner, "Warehouse", "WH", { kind: "WAREHOUSE" });
  owner = await signIn(made.owner.id);
  for (const branch of [gujrat, lahore, islamabad]) {
    chickenIn.set(branch, (await prisma.ingredient.create({ data: { restaurantId: branch, name: "Chicken", baseUnit: "g", purchaseUnit: "kg" } })).id);
  }
  supplierId = (await prisma.supplier.create({ data: { restaurantId: warehouse, name: "Punjab Poultry", paymentTermDays: 7 } })).id;
});
after(clearOrgs);

describe("buying for several branches", () => {
  test("20 + 35 + 25 kg become one order of 80 kg, and every kilogram keeps its branch", async () => {
    const ids = [await ask(gujrat, 20), await ask(lahore, 35), await ask(islamabad, 25)];
    await assert.rejects(buy(ids), { statusCode: 409 }, "nothing is ordered before it is approved");
    for (const id of ids) await approve(id);
    const order = await buy(ids);
    assert.equal(order.lines.length, 1);
    assert.equal(order.lines[0].quantity, 80_000);
    assert.deepEqual(order.lines[0].parts.map((p) => [p.branchId, p.quantity]), [[gujrat, 20_000], [lahore, 35_000], [islamabad, 25_000]]);
    assert.equal(Number((await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: order.id } })).total), 64_000);
    await assert.rejects(buy(ids), { statusCode: 409 }, "the same request is never bought twice");

    await assert.rejects(act(owner, "purchases", "distribute", { id: ids[0] }), { statusCode: 409 }, "goods that did not arrive cannot be handed on");
    await receive(order.id, 30);
    await act(owner, "purchases", "distribute", { id: ids[0] });
    await assert.rejects(act(owner, "purchases", "distribute", { id: ids[1] }), /10 kg of this order can be handed on, and 35 kg are needed/);
    await receive(order.id, 50);
    await act(owner, "purchases", "distribute", { id: ids[1] });
    await act(owner, "purchases", "distribute", { id: ids[2] });
    await assert.rejects(act(owner, "purchases", "distribute", { id: ids[2] }), { statusCode: 409 });

    const transfers = await prisma.stockTransfer.findMany({ where: { fromId: warehouse }, include: { items: true }, orderBy: { createdAt: "asc" } });
    assert.deepEqual(transfers.map((t) => [t.toId, Number(t.items[0].requested)]), [[gujrat, 20_000], [lahore, 35_000], [islamabad, 25_000]]);
    assert.equal(await onHand(warehouse), 80_000, "until they travel, all goods are in one place");
    for (const t of transfers) {
      const itemId = t.items[0].id, quantity = Number(t.items[0].requested);
      await act(owner, "transfers", "approve", { id: t.id, items: [{ itemId, quantity }] });
      await act(owner, "transfers", "dispatch", { id: t.id, items: [{ itemId, quantity }] });
      await act(owner, "transfers", "receive", { id: t.id, items: [{ itemId, received: quantity }] });
    }
    assert.deepEqual(await Promise.all([warehouse, gujrat, lahore, islamabad].map(onHand)), [0, 20_000, 35_000, 25_000]);
    assert.equal(await prisma.ingredient.count({ where: { restaurantId: { in: [gujrat, lahore, islamabad, warehouse] }, name: "Chicken" } }), 4, "no branch got a second chicken");
    const { allocations } = await page();
    assert.deepEqual(allocations[0].items[0].parts.map((p) => p.quantity).sort(), [20_000, 25_000, 35_000]);
    assert.ok(allocations[0].items[0].parts.every((p) => p.handedOn));
  });

  test("the debt belongs to the buyer alone, and costs are compared by what was paid", async () => {
    const { suppliers, costs } = await page();
    const poultry = suppliers.find((s) => s.name === "Punjab Poultry")!;
    assert.deepEqual([poultry.bought, poultry.owed, poultry.branches.length], [64_000, 64_000, 1]);
    const local = await prisma.supplier.create({ data: { restaurantId: lahore, name: "Local Shop" } });
    await inventoryResources.purchases(lahore, owner, "save", { supplierId: local.id, receiveNow: true, items: [{ ingredientId: chickenIn.get(lahore)!, quantity: 10, unit: "kg", unitPrice: 900 }] });
    const chicken = (await page()).costs.find((c) => c.name === "Chicken")!;
    assert.deepEqual(chicken.places.map((p) => [p.branch, p.price, p.extra]), [["Warehouse", 800, 0], ["Lahore DHA", 900, 1_000]]);
    assert.equal(chicken.average, 811.11, "90 kg for 73,000, not the middle of both prices");
    assert.equal(costs.length, 1);
    assert.equal((await read<{ sheet: { cards: { key: string; value: number }[] } }>(owner, "sheet", "page=overview&tab=summary&period=today")).sheet.cards.find((c) => c.key === "owed")!.value, 73_000);
  });

  test("a shared supplier keeps separate balances, and sharing twice adds nothing", async () => {
    await act(owner, "purchases", "shareSupplier", { supplierId, branchIds: [lahore, islamabad] });
    await act(owner, "purchases", "shareSupplier", { supplierId, branchIds: [lahore, islamabad] });
    const poultry = (await page()).suppliers.filter((s) => s.name === "Punjab Poultry");
    assert.equal(poultry.length, 1);
    assert.deepEqual([poultry[0].branches.length, poultry[0].owed], [3, 64_000]);
  });

  test("a cancelled order frees its requests, and stock at hand can answer one", async () => {
    const id = await ask(islamabad, 5);
    await approve(id);
    const order = await buy([id]);
    await inventoryResources.purchases(warehouse, owner, "move", { id: order.id, move: "cancel" });
    await act(owner, "purchases", "reopen", { id });
    const transfer = await act<{ id: string }>(owner, "purchases", "supply", { id, fromId: lahore });
    assert.equal((await prisma.stockTransfer.findUniqueOrThrow({ where: { id: transfer.id } })).fromId, lahore);
    assert.equal((await page()).rows.find((r) => r.id === id)!.status, "FULFILLED");
  });

  test("a branch manager asks for the own branch and decides nothing", async () => {
    const manager = await addPerson(lahore, "Purchase Manager", "MANAGER");
    const atLahore = await signIn(manager.id);
    const id = await ask(lahore, 3, atLahore);
    await assert.rejects(act(atLahore, "purchases", "request", { branchId: gujrat, items: [{ ingredientId: chickenIn.get(gujrat)!, quantity: 1 }] }), { statusCode: 403 });
    await assert.rejects(act(atLahore, "purchases", "decide", { id, approve: true }), { statusCode: 403 });
    const view = await page(atLahore);
    assert.deepEqual([view.suppliers.length, view.costs.length], [0, 0]);
    assert.ok(view.rows.every((r) => !r.steps.includes("decide")));
    await act(atLahore, "purchases", "cancel", { id });
  });

  test("stock is counted in one place, and shortages are matched with spare stock", async () => {
    await prisma.ingredient.update({ where: { id: chickenIn.get(islamabad)! }, data: { minimumStock: 30_000, maximumStock: 40_000 } });
    const stock = await read<{ rows: { name: string; onHand: number; places: unknown[] }[]; totals: { value: number }; suggestions: { quantity: number; to: string }[] }>(owner, "stock");
    const chicken = stock.rows.filter((r) => r.name === "Chicken");
    assert.equal(chicken.length, 1);
    assert.equal(chicken[0].onHand, 90_000);
    assert.equal(chicken[0].places.length, 4);
    assert.deepEqual(stock.suggestions.map((s) => [s.to, s.quantity]), [["Islamabad", 15_000]]);
  });
});
