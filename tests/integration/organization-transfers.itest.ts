import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { ACCOUNT } from "@/lib/finance/accounts";
import { profitAndLoss, trialBalance } from "@/lib/finance/statements";
import { roundMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { balances, ensureChart, syncLedger } from "@/services/finance/ledger.service";
import { inTransaction, levelsOf, lockIngredient, receiveStock } from "@/services/inventory/stock.service";
import type { OrgActor } from "@/services/organization/context";
import { act, addBranch, addPerson, clearOrgs, createOrg, read, signIn } from "./organization-world";

let owner: OrgActor;
let main: string, lahore: string, warehouse: string, chicken: string;
let other: Awaited<ReturnType<typeof createOrg>>;

const onHand = async (ingredientId: string) => levelsOf(await prisma.ingredientBatch.findMany({ where: { ingredientId } })).onHand;
const reserved = async (ingredientId: string) => Number((await prisma.ingredient.findUniqueOrThrow({ where: { id: ingredientId } })).reserved);
const transfer = (id: string) => prisma.stockTransfer.findUniqueOrThrow({ where: { id }, include: { items: true } });
const there = async (branch: string, name = "Chicken") => prisma.ingredient.findFirstOrThrow({ where: { restaurantId: branch, name } });

async function asked(quantity: number, from = warehouse, to = lahore) {
  const { id } = await act<{ id: string }>(owner, "transfers", "request", { fromId: from, toId: to, items: [{ ingredientId: (await there(from)).id, quantity }] });
  return { id, itemId: (await transfer(id)).items[0].id };
}
async function sent(quantity: number) {
  const { id, itemId } = await asked(quantity);
  await act(owner, "transfers", "approve", { id, items: [{ itemId, quantity }] });
  await act(owner, "transfers", "dispatch", { id, items: [{ itemId, quantity }] });
  return { id, itemId };
}
/** Value of the account between branches over the whole organization. */
async function between() {
  const entries = await prisma.branchEntry.findMany({ where: { organizationId: owner.organization.id } });
  return roundMoney(entries.reduce((s, e) => s + (e.kind.endsWith("OUT") ? 1 : -1) * Number(e.value), 0));
}

before(async () => {
  const org = await createOrg("transfer");
  owner = org.actor;
  main = org.restaurant.id;
  lahore = await addBranch(owner, "Lahore", "LHR-01");
  owner = await signIn(org.owner.id);
  warehouse = await addBranch(owner, "Central Warehouse", "WHS-01", { kind: "WAREHOUSE" });
  owner = await signIn(org.owner.id);
  const item = await prisma.ingredient.create({ data: { restaurantId: warehouse, name: "Chicken", sku: "CHK", baseUnit: "g", purchaseUnit: "kg" } });
  chicken = item.id;
  await inTransaction(async (tx) => {
    await receiveStock(tx, await lockIngredient(tx, warehouse, chicken), { type: "OPENING", quantity: 60_000, unitCost: 0.7333, batchNumber: "A", expiresAt: new Date(Date.now() + 5 * 86_400_000) });
    await receiveStock(tx, await lockIngredient(tx, warehouse, chicken), { type: "OPENING", quantity: 40_000, unitCost: 0.7333, batchNumber: "B", expiresAt: new Date(Date.now() + 20 * 86_400_000) });
  });
  other = await createOrg("stranger");
});
after(async () => { await clearOrgs(); await prisma.$disconnect(); });

describe("stock between branches", () => {
  test("100 kg, 20 sent, 18 received: the missing 2 kg stay visible until somebody decides", async () => {
    const { id, itemId } = await asked(20_000);
    assert.equal(await onHand(chicken), 100_000, "asking changes nothing");
    await act(owner, "transfers", "approve", { id, items: [{ itemId, quantity: 20_000 }] });
    assert.equal(await reserved(chicken), 20_000);
    await act(owner, "transfers", "pick", { id });
    await act(owner, "transfers", "dispatch", { id, driver: "Aslam", items: [{ itemId, quantity: 20_000 }] });
    assert.equal(await onHand(chicken), 80_000);
    assert.equal(await reserved(chicken), 0);
    assert.equal(await between(), roundMoney(20_000 * 0.7333));
    await act(owner, "transfers", "depart", { id });
    await act(owner, "transfers", "receive", { id, items: [{ itemId, received: 18_000, missing: 2_000 }] });
    const arrived = await there(lahore);
    assert.equal(await onHand(arrived.id), 18_000);
    const row = await transfer(id);
    assert.equal(row.status, "DISPUTED");
    assert.equal(Number(row.items[0].missing), 2_000);
    assert.equal(await between(), roundMoney(2_000 * 0.7333), "the value of the missing goods is still open");
    const batch = await prisma.ingredientBatch.findFirstOrThrow({ where: { ingredientId: arrived.id } });
    assert.equal(batch.batchNumber, "A", "the lot and its expiry travel with the goods");
    assert.ok(batch.expiresAt);
    assert.equal(Number(arrived.averageCost), 0.7333);

    await act(owner, "transfers", "settle", { id, note: "Box found in the van, one kilo spoiled", items: [{ itemId, arrived: 1_000, lossAt: "from" }] });
    assert.equal(await onHand(arrived.id), 19_000);
    assert.equal(await between(), 0);
    const loss = await prisma.branchEntry.findFirstOrThrow({ where: { refId: id, kind: "STOCK_LOSS" } });
    assert.equal(loss.restaurantId, warehouse);
    await act(owner, "transfers", "complete", { id });
    assert.equal((await transfer(id)).status, "COMPLETED");
  });

  test("partial receipts add up, and nothing can be received twice or beyond what was sent", async () => {
    const before = await onHand((await there(lahore)).id);
    const { id, itemId } = await sent(3_333);
    await assert.rejects(act(owner, "transfers", "receive", { id, items: [{ itemId, received: 4_000 }] }), /still on the way/);
    await act(owner, "transfers", "receive", { id, items: [{ itemId, received: 1_111 }] });
    assert.equal((await transfer(id)).status, "PARTIALLY_RECEIVED");
    await act(owner, "transfers", "receive", { id, items: [{ itemId, received: 1_111 }] });
    await act(owner, "transfers", "receive", { id, items: [{ itemId, received: 1_111 }] });
    assert.equal((await transfer(id)).status, "RECEIVED");
    await assert.rejects(act(owner, "transfers", "receive", { id, items: [{ itemId, received: 1 }] }));
    assert.equal(await onHand((await there(lahore)).id), before + 3_333);
    assert.equal(await between(), 0, "three rounded parts are worth exactly the whole");
  });

  test("the same press twice, and two people at once, act once", async () => {
    const { id, itemId } = await asked(1_000);
    await act(owner, "transfers", "approve", { id, items: [{ itemId, quantity: 1_000 }] });
    const before = await onHand(chicken);
    const tries = await Promise.allSettled([0, 1, 2].map(() => act(owner, "transfers", "dispatch", { id, items: [{ itemId, quantity: 1_000 }] })));
    assert.equal(tries.filter((t) => t.status === "fulfilled").length, 1);
    assert.equal(await onHand(chicken), before - 1_000);
    const requestKey = randomUUID();
    const target = await there(lahore);
    const had = await onHand(target.id);
    await Promise.all([0, 1].map(() => act(owner, "transfers", "receive", { id, requestKey, items: [{ itemId, received: 500 }] })));
    assert.equal(await onHand(target.id), had + 500);
    await act(owner, "transfers", "receive", { id, items: [{ itemId, received: 500 }] });
  });

  test("goods that are promised elsewhere cannot be promised again", async () => {
    const free = (await read<{ ingredients: { id: string; free: number }[] }>(owner, "transfers", `stock=${warehouse}`)).ingredients.find((i) => i.id === chicken)!.free;
    const first = await asked(free);
    const second = await asked(free);
    const both = await Promise.allSettled([first, second].map((t) => act(owner, "transfers", "approve", { id: t.id, items: [{ itemId: t.itemId, quantity: free }] })));
    assert.equal(both.filter((b) => b.status === "fulfilled").length, 1);
    const won = both[0].status === "fulfilled" ? first : second;
    await act(owner, "transfers", "cancel", { id: won.id });
    assert.equal(await reserved(chicken), 0);
  });

  test("what never arrived can be taken back, and a branch can send to another branch or the warehouse", async () => {
    const before = await onHand(chicken);
    const { id, itemId } = await sent(700);
    await act(owner, "transfers", "receive", { id, items: [{ itemId, received: 200 }] });
    await act(owner, "transfers", "takeBack", { id });
    assert.equal(await onHand(chicken), before - 200);
    assert.equal((await transfer(id)).status, "RECEIVED");
    const back = await asked(100, lahore, warehouse);
    await act(owner, "transfers", "approve", { id: back.id, items: [{ itemId: back.itemId, quantity: 100 }] });
    await act(owner, "transfers", "dispatch", { id: back.id, items: [{ itemId: back.itemId, quantity: 100 }] });
    await act(owner, "transfers", "receive", { id: back.id, items: [{ itemId: back.itemId, received: 100 }] });
    assert.equal(await onHand(chicken), before - 100, "it returns to the same ingredient, not to a copy");
    assert.equal(await prisma.ingredient.count({ where: { restaurantId: warehouse } }), 1);
    assert.equal(await between(), 0);
  });

  test("branch staff act only for their own branch, and another organization sees nothing", async () => {
    const manager = await addPerson(lahore, "Lahore Manager", "MANAGER");
    const cashier = await addPerson(lahore, "Lahore Cashier", "CASHIER");
    const { id, itemId } = await asked(500);
    const atLahore = await signIn(manager.id);
    await assert.rejects(act(atLahore, "transfers", "approve", { id, items: [{ itemId, quantity: 500 }] }), { statusCode: 403 });
    assert.equal((await signIn(cashier.id)).can("transfers.request"), false);
    await assert.rejects(act(other.actor, "transfers", "approve", { id, items: [{ itemId, quantity: 500 }] }), { statusCode: 404 });
    assert.equal((await read<{ rows: unknown[] }>(other.actor, "transfers")).rows.length, 0);
    await assert.rejects(act(other.actor, "transfers", "request", { fromId: warehouse, toId: other.restaurant.id, items: [{ ingredientId: chicken, quantity: 1 }] }), { statusCode: 404 });
    await act(owner, "transfers", "reject", { id });
  });
});

describe("money between branches", () => {
  const ask = async (amount: number) => (await act<{ id: string }>(owner, "funds", "request", { fromId: main, toId: lahore, amount, fromAccount: ACCOUNT.bank, toAccount: ACCOUNT.drawer, purpose: "Opening float" })).id;

  test("books balance in both branches, and nothing looks like a sale or a cost", async () => {
    for (const restaurantId of [main, lahore, warehouse]) {
      await ensureChart(prisma, restaurantId);
      await prisma.financeSettings.upsert({ where: { restaurantId }, create: { restaurantId, activatedAt: new Date(), startDate: new Date(Date.now() - 86_400_000) }, update: {} });
    }
    const id = await ask(50_000);
    await act(owner, "funds", "approve", { id });
    await assert.rejects(act(owner, "funds", "approve", { id }), { statusCode: 409 });
    await act(owner, "funds", "receive", { id, amount: 49_000 });
    const find = async (branch: string, code: string) => { const b = (await balances(branch)).find((a) => a.code === code)!; return roundMoney(b.debit - b.credit); };
    const all = [main, lahore, warehouse];
    for (const branch of all) await syncLedger(branch);
    assert.equal(await find(main, ACCOUNT.bank), -50_000);
    assert.equal(await find(lahore, ACCOUNT.drawer), 49_000);
    const open = (await Promise.all(all.map((b) => find(b, ACCOUNT.interbranch)))).reduce((s, v) => s + v, 0);
    assert.equal(roundMoney(open), 1_000, "only the difference is left between the branches");
    await act(owner, "funds", "settle", { id, outcome: "LOST", note: "Short at the counter" });
    for (const branch of all) { await syncLedger(branch); await syncLedger(branch); }
    assert.equal(roundMoney((await Promise.all(all.map((b) => find(b, ACCOUNT.interbranch)))).reduce((s, v) => s + v, 0)), 0);
    for (const branch of all) {
      const book = await balances(branch);
      assert.ok(trialBalance(book).balanced, branch);
      assert.equal(profitAndLoss(book).netSales, 0);
    }
    assert.equal(profitAndLoss(await balances(main)).operatingExpenses, 1_000);
  });

  test("another organization cannot be paid", async () => {
    await assert.rejects(act(owner, "funds", "request", { fromId: main, toId: other.restaurant.id, amount: 5, fromAccount: ACCOUNT.bank, toAccount: ACCOUNT.bank, purpose: "No way" }), { statusCode: 404 });
  });
});
