import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type { Sheet } from "@/lib/analytics/sheet";
import { ACCOUNT } from "@/lib/finance/accounts";
import { trialBalance } from "@/lib/finance/statements";
import { roundMoney } from "@/lib/finance/money";
import { prisma } from "@/lib/prisma";
import { stockValues } from "@/services/analytics/sheets/operations";
import { riderPayroll } from "@/services/delivery/payroll.service";
import { deliveryReady } from "@/services/delivery/ready";
import { balances, ensureChart, syncLedger } from "@/services/finance/ledger.service";
import { inTransaction, levelsOf, lockIngredient, receiveStock } from "@/services/inventory/stock.service";
import type { OrgActor } from "@/services/organization/context";
import { getWorkforceDashboardData } from "@/services/workforce.service";
import { previewRestore, restoreRequestSchema } from "@/services/restore.service";
import { act, addBranch, addPerson, clearOrgs, createOrg, inventoryResources, read, signIn } from "./organization-world";

const DAY = 86_400_000;
let boss: OrgActor, bossId: string, organizationId: string, gujrat: string, lahore: string, warehouse: string;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const onHand = async (branch: string, name = "Chicken") => { const item = await prisma.ingredient.findFirst({ where: { restaurantId: branch, name, isActive: true } }); return item ? levelsOf(await prisma.ingredientBatch.findMany({ where: { ingredientId: item.id } })).onHand : 0; };
const item = (restaurantId: string, name: string, data: object = {}) => prisma.ingredient.create({ data: { restaurantId, name, baseUnit: "g", purchaseUnit: "kg", ...data } });
const stock = (restaurantId: string, id: string, quantity: number, unitCost = 1) => inTransaction(async (tx) => receiveStock(tx, await lockIngredient(tx, restaurantId, id), { type: "OPENING", quantity, unitCost }));
const line = async (id: string) => (await prisma.stockTransferItem.findFirstOrThrow({ where: { transferId: id } })).id;
const status = async (id: string) => (await prisma.stockTransfer.findUniqueOrThrow({ where: { id } })).status;

async function send(from: string, to: string, ingredientId: string, quantity: number) {
  const { id } = await act<{ id: string }>(boss, "transfers", "request", { fromId: from, toId: to, items: [{ ingredientId, quantity }] });
  await act(boss, "transfers", "approve", { id, items: [{ itemId: await line(id), quantity }] });
  await act(boss, "transfers", "dispatch", { id, items: [{ itemId: await line(id), quantity }] });
  return id;
}
const receive = async (id: string, received: number, missing = 0) => act(boss, "transfers", "receive", { id, items: [{ itemId: await line(id), received, missing }] });
async function openBooks(restaurantId: string, startDate: Date) {
  await ensureChart(prisma, restaurantId);
  await prisma.financeSettings.upsert({ where: { restaurantId }, create: { restaurantId, activatedAt: startDate, startDate }, update: { startDate, activatedAt: startDate } });
}
const sheet = async (tab: string, query = "period=today") => (await read<{ sheet: Sheet }>(boss, "sheet", `page=overview&tab=${tab}&${query}`)).sheet;
const branch = async (name: string, code: string, extra: Record<string, unknown> = {}) => { const id = await addBranch(boss, name, code, extra); boss = await signIn(bossId); return id; };

before(async () => {
  const org = await createOrg("books");
  ({ organizationId } = org);
  bossId = org.owner.id;
  boss = org.actor;
  gujrat = org.restaurant.id;
  lahore = await branch("Lahore", "LHE-01");
  warehouse = await branch("Warehouse", "WHS-01", { kind: "WAREHOUSE" });
  const chicken = await item(warehouse, "Chicken");
  await stock(warehouse, chicken.id, 100_000);
});
after(async () => { await clearOrgs(); await prisma.$disconnect(); });
const chicken = () => prisma.ingredient.findFirstOrThrow({ where: { restaurantId: warehouse, name: "Chicken" } });

describe("items of two branches", () => {
  it("are matched by name before a number that both use for something else", async () => {
    const salt = await item(warehouse, "Salt", { sku: "001" });
    await stock(warehouse, salt.id, 5_000);
    await item(lahore, "Sugar", { sku: "001" });
    await item(lahore, "Salt", { sku: "002" });
    await receive(await send(warehouse, lahore, salt.id, 1_000), 1_000);
    assert.deepEqual([await onHand(lahore, "Salt"), await onHand(lahore, "Sugar")], [1_000, 0]);
  });

  it("come back into use when goods arrive for an item that was put away", async () => {
    const oil = await item(warehouse, "Oil");
    await stock(warehouse, oil.id, 5_000);
    await item(lahore, "Oil", { isActive: false });
    await receive(await send(warehouse, lahore, oil.id, 2_000), 2_000);
    assert.equal(await onHand(lahore, "Oil"), 2_000);
  });
});

describe("transfers and what depends on them", () => {
  it("opens a purchase request again when the goods do not come", async () => {
    const wanted = (await prisma.ingredient.findFirst({ where: { restaurantId: lahore, name: "Chicken" } })) ?? (await item(lahore, "Chicken"));
    const supplied = async () => {
      const { id } = await act<{ id: string }>(boss, "purchases", "request", { branchId: lahore, items: [{ ingredientId: wanted.id, quantity: 1_000 }] });
      await act(boss, "purchases", "decide", { id, approve: true });
      return { id, transfer: (await act<{ id: string }>(boss, "purchases", "supply", { id, fromId: warehouse })).id };
    };
    const state = async (id: string) => { const r = await prisma.purchaseRequest.findUniqueOrThrow({ where: { id } }); return [r.status, r.transferId]; };
    const first = await supplied();
    assert.deepEqual(await state(first.id), ["FULFILLED", first.transfer]);
    await act(boss, "transfers", "reject", { id: first.transfer });
    assert.deepEqual(await state(first.id), ["APPROVED", null]);

    const second = await supplied();
    await act(boss, "transfers", "approve", { id: second.transfer, items: [{ itemId: await line(second.transfer), quantity: 1_000 }] });
    await act(boss, "transfers", "dispatch", { id: second.transfer, items: [{ itemId: await line(second.transfer), quantity: 1_000 }] });
    await act(boss, "transfers", "takeBack", { id: second.transfer });
    assert.equal(await status(second.transfer), "RETURNED");
    assert.deepEqual(await state(second.id), ["APPROVED", null]);
    for (const { id } of [first, second]) await act(boss, "purchases", "cancel", { id });
  });

  it("lets a branch be archived after a transfer came back", async () => {
    const small = await branch("Small", "SML-01");
    const id = await send(warehouse, small, (await chicken()).id, 500);
    await act(boss, "transfers", "takeBack", { id });
    await act(boss, "branches", "status", { id: small, status: "ARCHIVED" });
    assert.equal((await prisma.branch.findUniqueOrThrow({ where: { restaurantId: small } })).status, "ARCHIVED");
    boss = await signIn(bossId);
  });

  it("does not let one branch put its loss on the other", async () => {
    const manager = await addPerson(lahore, "Lahore Manager", "MANAGER");
    await act(boss, "staff", "assign", { userId: manager.id, role: "BRANCH_MANAGER", scope: "BRANCHES", branchIds: [lahore] });
    const seat = await signIn(manager.id);
    const id = await send(warehouse, lahore, (await chicken()).id, 1_000);
    await receive(id, 800, 200);
    const decide = async (lossAt: string) => act(seat, "transfers", "settle", { id, note: "Could not be found", items: [{ itemId: await line(id), lossAt }] });
    await assert.rejects(decide("from"), /Warehouse can accept its loss/);
    assert.equal(await status(id), "DISPUTED");
    await decide("to");
    assert.equal(await status(id), "RECONCILED");
  });

  it("hands on a short delivery once the order is closed, and odd amounts completely", async () => {
    const supplier = await prisma.supplier.create({ data: { restaurantId: warehouse, name: "Poultry" } });
    const wanted = await prisma.ingredient.findFirstOrThrow({ where: { restaurantId: lahore, name: "Chicken" } });
    const order = async (quantity: number) => {
      const { id } = await act<{ id: string }>(boss, "purchases", "request", { branchId: lahore, items: [{ ingredientId: wanted.id, quantity }] });
      await act(boss, "purchases", "decide", { id, approve: true });
      const bought = await act<{ id: string }>(boss, "purchases", "order", { requestIds: [id], buyerId: warehouse, supplierId: supplier.id, prices: [] });
      const row = await prisma.purchaseOrderItem.findFirstOrThrow({ where: { purchaseOrderId: bought.id } });
      const arrive = (received: number) => inventoryResources.purchases(warehouse, boss, "receive", { id: bought.id, items: [{ itemId: row.id, received }] });
      return { id, purchaseId: bought.id, ordered: Number(row.quantity), arrive };
    };
    const odd = await order(333.4);
    await odd.arrive(odd.ordered);
    await act(boss, "purchases", "distribute", { id: odd.id });

    const short = await order(10_000);
    await short.arrive(7);
    await assert.rejects(act(boss, "purchases", "distribute", { id: short.id }), /7 kg of this order can be handed on/);
    await inventoryResources.purchases(warehouse, boss, "move", { id: short.purchaseId, move: "close" });
    const transfer = await act<{ id: string }>(boss, "purchases", "distribute", { id: short.id });
    assert.equal(Number((await prisma.stockTransferItem.findFirstOrThrow({ where: { transferId: transfer.id } })).requested), 7_000);
    assert.equal((await prisma.purchaseRequest.findUniqueOrThrow({ where: { id: short.id } })).status, "FULFILLED");
  });

  it("values stock at an earlier moment with the transfers since then", async () => {
    const moment = new Date();
    const before = (await stockValues(warehouse, moment)).now;
    const salt = await prisma.ingredient.findFirstOrThrow({ where: { restaurantId: warehouse, name: "Salt" } });
    await receive(await send(warehouse, lahore, salt.id, 3_000), 3_000);
    const now = await stockValues(warehouse, moment);
    assert.ok(now.now < before);
    assert.equal(now.then, before);
  });
});

describe("books of several branches", () => {

  it("close without a rest when the books were opened on different days", async () => {
    await openBooks(gujrat, ago(30));
    await openBooks(warehouse, ago(30));
    await openBooks(lahore, new Date(Date.now() + 1_000));
    await prisma.$executeRaw`UPDATE "BranchEntry" SET "createdAt" = "createdAt" - interval '10 days' WHERE "organizationId" = ${organizationId}`;
    await openBooks(lahore, ago(5));
    const moving = await prisma.stockTransfer.count({ where: { organizationId, status: { in: ["DISPATCHED", "IN_TRANSIT", "PARTIALLY_RECEIVED", "DISPUTED"] } } });
    assert.equal(moving, 0, "nothing is on the way");
    const view = await sheet("balance");
    assert.equal(view.cards.find((c) => c.key === "moving")!.value, 0);
    for (const id of [gujrat, lahore, warehouse]) assert.ok(trialBalance(await balances(id)).balanced);
  });

  it("stay open when an account that was used no longer exists", async () => {
    await prisma.branchEntry.create({ data: { organizationId, restaurantId: lahore, counterpartId: gujrat, kind: "MONEY_IN", key: randomUUID(), value: 500, refId: randomUUID(), refNumber: "FND-99999", accountCode: "1131", createdBy: "Test" } });
    await syncLedger(lahore);
    const bank = (await balances(lahore)).find((a) => a.code === ACCOUNT.bank)!;
    assert.equal(roundMoney(bank.debit - bank.credit), 500, "the money is in the standard bank account");
    await prisma.branchEntry.create({ data: { organizationId, restaurantId: gujrat, counterpartId: lahore, kind: "MONEY_OUT", key: randomUUID(), value: 500, refId: randomUUID(), refNumber: "FND-99999", createdBy: "Test" } });
    await syncLedger(gujrat);
  });

  it("keep bank accounts apart that only share a number", async () => {
    for (const [restaurantId, name, amount] of [[gujrat, "HBL Gujrat", 100], [lahore, "Meezan Lahore", 250]] as const) {
      const bank = await prisma.financeAccount.create({ data: { restaurantId, code: "1131", name, type: "ASSET", isCash: true } });
      const equity = await prisma.financeAccount.findFirstOrThrow({ where: { restaurantId, code: ACCOUNT.capital } });
      await prisma.journalEntry.create({ data: { restaurantId, sourceKey: randomUUID(), sourceType: "MANUAL", date: new Date(), description: "Start", lines: { create: [{ accountId: bank.id, debit: amount, credit: 0 }, { accountId: equity.id, debit: 0, credit: amount }] } } });
    }
    const rows = (await sheet("balance")).tables[0].rows;
    assert.deepEqual(["HBL Gujrat", "Meezan Lahore"].map((name) => rows.find((r) => r.name === name)?.total), [100, 250]);
  });
});

describe("people who change branches", () => {
  it("keeps a rider's pay agreement and what they still have to get", async () => {
    await deliveryReady();
    const rider = await addPerson(gujrat, "Rider Aslam", "WAITER");
    await act(boss, "staff", "move", { userId: rider.id, toId: lahore, role: "RIDER" });
    const old = await prisma.riderProfile.findUniqueOrThrow({ where: { userId: rider.id } });
    await prisma.riderProfile.update({ where: { id: old.id }, data: { payModel: "HYBRID", monthlySalary: 32_000, perDelivery: 80 } });
    await prisma.riderEarning.create({ data: { restaurantId: lahore, riderId: old.riderId, kind: "BONUS", key: randomUUID(), amount: 1_500, status: "PAYROLL", note: "Test" } });
    await act(boss, "staff", "move", { userId: rider.id, toId: gujrat, role: "RIDER" });
    const profile = await prisma.riderProfile.findUniqueOrThrow({ where: { userId: rider.id } });
    assert.deepEqual([profile.restaurantId, profile.payModel, Number(profile.monthlySalary), Number(profile.perDelivery)], [gujrat, "HYBRID", 32_000, 80]);
    assert.deepEqual((await riderPayroll(gujrat, ago(30))).get(rider.id), { salary: 32_000, earnings: 1_500 });
    assert.equal((await riderPayroll(lahore, ago(30))).has(rider.id), false, "and it is paid once");
  });

  it("pays overtime that was worked in another branch", async () => {
    const waiter = await addPerson(gujrat, "Waiter Bilal", "WAITER");
    await prisma.staffShift.create({ data: { restaurantId: lahore, userId: waiter.id, clockInAt: ago(2), clockOutAt: new Date(ago(2).getTime() + 10 * 3_600_000), totalMinutes: 600 } });
    const home = (await getWorkforceDashboardData(gujrat)).employees.find((e) => e.id === waiter.id)!;
    assert.deepEqual([home.totalMinutes30d, home.overtimeMinutes30d], [600, 120]);
    assert.ok(home.payroll!.overtimePay > 0);
    assert.equal((await getWorkforceDashboardData(lahore)).employees.some((e) => e.id === waiter.id), false);
  });

  it("counts somebody who left up to their last day", async () => {
    const [left, stays] = [await addPerson(gujrat, "Waiter Gone", "WAITER"), await addPerson(gujrat, "Waiter Stays", "WAITER")];
    await prisma.user.updateMany({ where: { id: { in: [left.id, stays.id] } }, data: { joinedAt: ago(100) } });
    await prisma.user.update({ where: { id: left.id }, data: { isActive: false } });
    const day = (n: number) => ago(n).toISOString().slice(0, 10);
    for (const d of [20, 19]) await prisma.staffShift.create({ data: { restaurantId: gujrat, userId: left.id, clockInAt: ago(d), clockOutAt: new Date(ago(d).getTime() + 8 * 3_600_000), totalMinutes: 480 } });
    const { rows } = (await sheet("payroll", `period=custom&from=${day(21)}&to=${day(1)}`)).tables.find((t) => t.id === "people")!;
    const due = (name: string) => Number(rows.find((r) => r.name === name)!.full);
    assert.ok(due("Waiter Gone") < due("Waiter Stays") / 4, `${due("Waiter Gone")} of ${due("Waiter Stays")}`);
  });
});

describe("backups after work between branches", () => {
  it("bring head office records back although a number was given again", async () => {
    const set = await act<{ id: string }>(boss, "backup", "start", { kind: "ORGANIZATION" });
    const rows = await prisma.stockTransfer.findMany({ where: { organizationId }, orderBy: { number: "asc" } });
    const [other, last] = [rows[0], rows.at(-1)!];
    await prisma.stockTransfer.deleteMany({ where: { id: { in: [last.id, other.id] } } });
    await prisma.stockTransfer.create({ data: { organizationId, number: last.number, fromId: warehouse, toId: lahore, requestedBy: "Somebody" } });
    await act(boss, "backup", "restore", { id: set.id, records: true, settings: false, confirm: true });
    assert.ok(await prisma.stockTransferItem.count({ where: { transferId: other.id } }), "the free number came back with its items");
    assert.equal(await prisma.stockTransfer.count({ where: { id: last.id } }), 0, "the number in use stays with its new record");
  });

  it("warn when goods moved after a branch was saved", async () => {
    const made = await act<{ id: string }>(boss, "backup", "start", { kind: "BRANCHES", branchIds: [lahore] });
    const set = await act<{ branches: { backupId: string }[] }>(boss, "backup", "step", { id: made.id });
    const preview = () => previewRestore({ restaurantId: lahore, userId: bossId, role: "OWNER" }, restoreRequestSchema.parse({ backupId: set.branches[0].backupId, mode: "complete" }));
    assert.doesNotMatch((await preview()).warnings.join(), /Goods moved/);
    await receive(await send(warehouse, lahore, (await chicken()).id, 100), 100);
    assert.match((await preview()).warnings.join(), /Goods moved to or from other branches after this backup was made: TRF-/);
  });
});
