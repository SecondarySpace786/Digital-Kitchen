import "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { ACCOUNT } from "@/lib/finance/accounts";
import { profitAndLoss, trialBalance } from "@/lib/finance/statements";
import { prisma } from "@/lib/prisma";
import { NO_REWARDS, type PosDraft, type SubmitInput } from "@/lib/validations/pos";
import { roleAccess } from "@/lib/viewer";
import { drawerResource, recordTransaction } from "@/services/finance/money.service";
import { balances, syncLedger } from "@/services/finance/ledger.service";
import { updateOrderStatus } from "@/services/operations.service";
import { getSlip } from "@/services/pos/catalog.service";
import type { PosActor } from "@/services/pos/context";
import { ensureOpen } from "@/services/loyalty/ledger.service";
import { saveHold } from "@/services/pos/hold.service";
import { claimAtTill, getWallet, quoteCart } from "@/services/pos/rewards.service";
import { cancelOrder, refundPayment, submitSale } from "@/services/pos/sale.service";
import { createWorkspace } from "./fixture";

let owner: PosActor;
let cashier: PosActor;
let burger: string;
let water: string;
let tableId: string;
let chicken: string;
let restaurantId: string;
let otherTable: string;
const workspaces: string[] = [];

async function workspace(tag: string) {
  const created = await createWorkspace(prisma, `${tag}-${randomUUID().slice(0, 6)}`);
  workspaces.push(created.restaurant.id);
  return created;
}

const actorOf = (role: "OWNER" | "CASHIER" | "WAITER", userId: string, id: string): PosActor => ({
  ...roleAccess(role), userId, email: "t@example.test", name: role, authMode: "traditional",
  restaurantId: id, restaurantSlug: "t", restaurantName: "T",
});

const draft = (items: PosDraft["items"], extra: Partial<PosDraft> = {}): PosDraft => ({
  orderType: "TAKEAWAY", guestName: "", guestEmail: "", deliveryPhone: "", deliveryAddress: "",
  ...NO_REWARDS, notes: "", items, ...extra,
});
const dish = (menuItemId: string, quantity = 1) => ({ menuItemId, quantity, modifierIds: [] });

const sale = (extra: Partial<SubmitInput>): SubmitInput => ({
  action: "submit", requestId: randomUUID(), orderIds: [], handOver: false, tip: 0, tenders: [], cashReceived: 0, ...extra,
});
const cash = (amount: number) => [{ method: "CASH" as const, amount }];

const order = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { items: true, payments: true } });
const stock = () => prisma.ingredient.findUniqueOrThrow({ where: { id: chicken }, include: { batches: true } });
const onHand = async () => (await stock()).batches.reduce((sum, b) => sum + Number(b.remaining), 0);

before(async () => {
  const mine = await workspace("pos");
  restaurantId = mine.restaurant.id;
  owner = actorOf("OWNER", mine.owner.id, restaurantId);
  const staff = await prisma.user.create({
    data: { restaurantId, name: "Cashier", email: `c-${randomUUID()}@example.test`, passwordHash: "x", role: "CASHIER" },
  });
  cashier = actorOf("CASHIER", staff.id, restaurantId);

  const station = await prisma.kitchenStation.findFirstOrThrow({ where: { restaurantId } });
  const category = await prisma.menuCategory.create({ data: { restaurantId, name: "Food" } });
  const item = (name: string, basePrice: number) =>
    prisma.menuItem.create({ data: { restaurantId, categoryId: category.id, kitchenStationId: station.id, name, basePrice } });
  burger = (await item("Burger", 650)).id;
  water = (await item("Water", 1000)).id;
  tableId = (await prisma.table.create({ data: { restaurantId, number: "T-01" } })).id;

  chicken = (await prisma.ingredient.create({
    data: { restaurantId, name: "Chicken", baseUnit: "g", purchaseUnit: "kg", averageCost: 1.5 },
  })).id;
  await prisma.ingredientBatch.create({ data: { restaurantId, ingredientId: chicken, received: 10_000, remaining: 10_000, unitCost: 1.5 } });
  await prisma.recipe.create({
    data: { restaurantId, name: "Burger", menuItemId: burger, lines: { create: { ingredientId: chicken, quantity: 200, unit: "g" } } },
  });
  await prisma.inventorySettings.create({ data: { restaurantId, enabled: true, enabledAt: new Date(0) } });
  await prisma.financeSettings.create({ data: { restaurantId, activatedAt: new Date() } });
  const { ensureChart } = await import("@/services/finance/ledger.service");
  await ensureChart(prisma, restaurantId);

  const other = await workspace("other");
  otherTable = (await prisma.table.create({ data: { restaurantId: other.restaurant.id, number: "X" } })).id;
});

after(async () => {
  const where = { restaurantId: { in: workspaces } };
  await prisma.recipe.deleteMany({ where });
  await prisma.journalEntry.deleteMany({ where });
  await prisma.restaurant.deleteMany({ where: { id: { in: workspaces } } });
  await prisma.$disconnect();
});

describe("point of sale", () => {
  test("three burgers: the server prices them, stock drops by 600 g once, and the books agree", async () => {
    const { orderIds } = await submitSale(owner, sale({ draft: draft([dish(burger, 3)]), tenders: cash(1950), cashReceived: 2000 }));
    const placed = await order(orderIds[0]);
    assert.equal(Number(placed.totalAmount), 1950);
    assert.equal(placed.status, "APPROVED", "paid food still has to be cooked");
    assert.equal(Number((await stock()).reserved), 600);
    assert.ok(placed.items[0].kitchenStationId);

    for (const status of ["PREPARING", "READY", "SERVED"] as const) await updateOrderStatus(owner, placed.id, status);
    assert.equal((await order(placed.id)).status, "COMPLETED");
    assert.equal(await onHand(), 9400);

    await syncLedger(restaurantId);
    await syncLedger(restaurantId);
    const books = await balances(restaurantId);
    const pnl = profitAndLoss(books);
    assert.deepEqual([pnl.netSales, pnl.cogs, pnl.grossProfit], [1950, 900, 1050]);
    assert.equal(trialBalance(books).balanced, true);

    const slip = await getSlip(owner, [placed.id]);
    assert.deepEqual([slip.total, slip.change, slip.balance], [1950, 50, 0]);
  });

  test("a repeated submit, even at the same moment, is one order and one payment", async () => {
    const request = sale({ draft: draft([dish(water)]), tenders: cash(1000) });
    const [first, second] = await Promise.all([submitSale(owner, request), submitSale(owner, request)]);
    assert.deepEqual(first.orderIds, second.orderIds);
    assert.equal((await order(first.orderIds[0])).payments.length, 1);
    assert.equal((await submitSale(owner, request)).repeated, true);
  });

  test("a part payment leaves the balance, and two cashiers cannot both collect it", async () => {
    const { orderIds } = await submitSale(owner, sale({ draft: draft([dish(water, 3)]), tenders: cash(1000) }));
    await submitSale(owner, sale({ orderIds, tenders: cash(1500) }));
    assert.equal((await getSlip(owner, orderIds)).balance, 500);

    const results = await Promise.allSettled([1, 2].map(() => submitSale(cashier, sale({ orderIds, tenders: cash(500) }))));
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal((await getSlip(owner, orderIds)).balance, 0);
    await assert.rejects(submitSale(owner, sale({ orderIds, tenders: cash(1) })), /already paid/);
  });

  test("a table's orders are settled together and the visit closes once served", async () => {
    const first = await submitSale(owner, sale({ draft: draft([dish(water)], { orderType: "DINE_IN", tableId }) }));
    const second = await submitSale(owner, sale({ draft: draft([dish(water)], { orderType: "DINE_IN", tableId }) }));
    const ids = [...first.orderIds, ...second.orderIds];
    const [a, b] = await Promise.all(ids.map(order));
    assert.ok(a.diningSessionId);
    assert.equal(a.diningSessionId, b.diningSessionId);

    await submitSale(owner, sale({ orderIds: ids, tenders: [{ method: "CARD", amount: 1200 }, { method: "JAZZCASH", amount: 800 }] }));
    for (const id of ids) await updateOrderStatus(owner, id, "SERVED");
    const table = await prisma.table.findUniqueOrThrow({ where: { id: tableId } });
    assert.deepEqual([table.status, table.activeSessionId], ["NEEDS_CLEANING", null]);
  });

  test("a held cart touches nothing, and only one terminal can complete it", async () => {
    const before = [await prisma.order.count({ where: { restaurantId } }), Number((await stock()).reserved)];
    const cart = draft([dish(burger)]);
    const { id } = await saveHold(owner, { reference: "Ali", total: 650, draft: cart });
    assert.deepEqual([await prisma.order.count({ where: { restaurantId } }), Number((await stock()).reserved)], before);

    const results = await Promise.allSettled([1, 2].map(() => submitSale(owner, sale({ draft: cart, holdId: id }))));
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  });

  test("a refund returns a payment once, and a paid order cannot just be cancelled", async () => {
    const { orderIds } = await submitSale(owner, sale({ draft: draft([dish(water)]), tenders: cash(1000), tip: 100 }));
    await assert.rejects(cancelOrder(owner, orderIds[0]), /Refund or reject/);
    const [payment] = (await order(orderIds[0])).payments;
    await assert.rejects(refundPayment(cashier, payment.id, "wrong dish"), /cannot do that/);
    await refundPayment(owner, payment.id, "wrong dish");
    await assert.rejects(refundPayment(owner, payment.id, "again"), /already refunded/);
    assert.equal(Number((await order(orderIds[0])).tipAmount), 0);
    await cancelOrder(owner, orderIds[0]);

    await syncLedger(restaurantId);
    assert.equal(trialBalance(await balances(restaurantId)).balanced, true);
  });

  test("loyalty is earned once and taken back on cancellation", async () => {
    const customer = await prisma.customer.create({ data: { restaurantId, name: "Sana", loyaltyPoints: 50 } });
    await ensureOpen(restaurantId);
    const reward = (await getWallet(owner, customer.id)).rewards.find((r) => r.points === 50)!;
    const voucher = await claimAtTill(owner, { customerId: customer.id, rewardId: reward.id, requestId: randomUUID() });
    const chosen = draft([dish(water)], { customerId: customer.id, voucherIds: [voucher.id], identityChecked: true });
    assert.equal((await quoteCart(owner, chosen)).discount, 150);
    const { orderIds } = await submitSale(owner, sale({ draft: { ...chosen, expectedDiscount: 150 } }));
    const points = async () => (await prisma.customer.findUniqueOrThrow({ where: { id: customer.id } })).loyaltyPoints;
    assert.equal(await points(), 0);
    assert.equal(Number((await order(orderIds[0])).totalAmount), 850);
    assert.deepEqual((await getSlip(owner, orderIds)).discounts, [{ label: "15% off your order", amount: 150 }]);
    await cancelOrder(owner, orderIds[0]);
    assert.equal((await getWallet(owner, customer.id)).vouchers.length, 1, "the reward is ready to use again");
    assert.equal(await points(), 0);
  });

  test("the last portions go to one cashier only", async () => {
    await prisma.ingredientBatch.updateMany({ where: { ingredientId: chicken }, data: { remaining: 200 + Number((await stock()).reserved) } });
    const results = await Promise.allSettled([1, 2].map(() => submitSale(owner, sale({ draft: draft([dish(burger)]) }))));
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.match(String((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason), /Not enough Chicken/);
  });

  test("permissions, limits and tenant boundaries are enforced on the server", async () => {
    await prisma.posSettings.create({ data: { restaurantId, maxDiscountPercent: 10 } });
    const discounted = draft([dish(water)], { discount: { type: "PERCENT", value: 25, reason: "regular" } });
    await assert.rejects(submitSale(cashier, sale({ draft: discounted })), /need a manager/);
    await submitSale(owner, sale({ draft: discounted }));

    await assert.rejects(submitSale(owner, sale({ draft: draft([dish(water)], { orderType: "DINE_IN", tableId: otherTable }) })), /Table not found/);
    const waiter = actorOf("WAITER", cashier.userId, restaurantId);
    await assert.rejects(submitSale(waiter, sale({ draft: draft([dish(water)]), tenders: cash(1000) })), /cannot do that/);
    await assert.rejects(submitSale(owner, sale({ draft: draft([dish(water)]), tenders: cash(1000), cashReceived: 500 })), /less than/);
  });

  test("an order awaiting approval cannot be paid", async () => {
    const pending = await prisma.order.create({
      data: { restaurantId, orderNumber: `QR-${randomUUID().slice(0, 8)}`, subtotal: 100, taxAmount: 0, serviceCharge: 0, totalAmount: 100 },
    });
    await assert.rejects(submitSale(owner, sale({ orderIds: [pending.id], tenders: cash(100) })), /must be approved/);
  });

  test("delivery orders reach the delivery board", async () => {
    const { orderIds } = await submitSale(owner, sale({
      draft: draft([dish(water)], { orderType: "DELIVERY", deliveryPhone: "03001234567", deliveryAddress: "1 Mall Road" }),
    }));
    const delivery = await prisma.delivery.findUniqueOrThrow({ where: { orderId: orderIds[0] } });
    assert.equal(delivery.status, "PENDING");
  });

  test("the drawer reconciles to the expected shortage", async () => {
    const shop = await workspace("drawer");
    const actor = actorOf("OWNER", shop.owner.id, shop.restaurant.id);
    const category = await prisma.menuCategory.create({ data: { restaurantId: actor.restaurantId, name: "F" } });
    const meal = await prisma.menuItem.create({ data: { restaurantId: actor.restaurantId, categoryId: category.id, name: "Feast", basePrice: 1000 } });
    await prisma.financeSettings.create({ data: { restaurantId: actor.restaurantId, activatedAt: new Date(0) } });
    const { ensureChart } = await import("@/services/finance/ledger.service");
    await ensureChart(prisma, actor.restaurantId);
    await prisma.posSettings.create({ data: { restaurantId: actor.restaurantId, requireDrawer: true } });

    await assert.rejects(submitSale(actor, sale({ draft: draft([dish(meal.id)]), tenders: cash(1000) })), /Open the cash drawer/);
    await drawerResource.actions!.open.run(actor, { openingFloat: 5000 });
    await submitSale(actor, sale({ draft: draft([dish(meal.id, 19)]), tenders: cash(19_000) }));
    await submitSale(actor, sale({ draft: draft([dish(meal.id, 7)]), tenders: [{ method: "CARD", amount: 7000 }] }));
    const small = await submitSale(actor, sale({ draft: draft([dish(meal.id)]), tenders: cash(1000) }));
    const [payment] = (await order(small.orderIds[0])).payments;
    await refundPayment(actor, payment.id, "returned");
    await syncLedger(actor.restaurantId);
    await recordTransaction(actor, { kind: "transfer", amount: 2000, from: ACCOUNT.drawer, to: ACCOUNT.cash, date: null, description: "Expense paid" });
    await drawerResource.actions!.move.run(actor, { direction: "drop", amount: 5000, description: "To bank" });

    const { open } = (await drawerResource.read(actor, new URLSearchParams())) as { open: { expected: number } };
    // 5,000 float + 20,000 cash sales - 1,000 refunded - 2,000 expenses - 5,000 dropped.
    assert.equal(open.expected, 17_000);
    await assert.rejects(Promise.resolve(drawerResource.actions!.close.run(actor, { counted: 18_800 })), /Give a reason/);
    await drawerResource.actions!.close.run(actor, { counted: 16_800, reason: "Short" });
    const closed = await prisma.cashSession.findFirstOrThrow({ where: { restaurantId: actor.restaurantId } });
    assert.equal(Number(closed.counted) - Number(closed.expected), -200);
  });
});
