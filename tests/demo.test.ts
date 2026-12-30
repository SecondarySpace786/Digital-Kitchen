import test from "node:test";
import assert from "node:assert/strict";
import { DEMO_PRESETS } from "@/lib/demo/config";
import { WORLD_KEYS } from "@/lib/demo/context";
import { SeededRandom } from "@/lib/demo/prng";
import { buildWorld, DEMO_MODULES, resolveModules } from "@/lib/demo/registry";

const now = new Date("2026-06-15T14:00:00Z");
const build = (preset: keyof typeof DEMO_PRESETS = "small", seed = "unit", days = 30) =>
  buildWorld({
    restaurantId: "demo1", counts: DEMO_PRESETS[preset], days, now, rng: new SeededRandom(seed),
    accounts: [{ id: "owner", role: "OWNER", name: "Demo Owner" }, { id: "waiter", role: "WAITER", name: "Demo Waiter" }],
    taxRate: 5, serviceRate: 2.5,
  }).world;

const sum = (rows: number[]) => Math.round(rows.reduce((a, b) => a + b, 0) * 100) / 100;
const world = build("medium", "unit", 90);

test("one seed always builds the same data", () => {
  assert.deepEqual(build(), build());
  assert.notDeepEqual(build().order, build("small", "other").order);
});

test("record counts follow the preset", () => {
  assert.equal(world.order.length, 1500);
  assert.equal(world.table.length, 40);
  assert.equal(world.menuItem.length, 100);
  assert.equal(world.customer.length, 300);
  assert.equal(world.ingredient.length, 150);
  assert.equal(world.comboDeal.length, 15);
  assert.ok(world.purchaseOrder.length >= 80 && world.purchaseOrder.length <= 130, `${world.purchaseOrder.length} purchases`);
  assert.ok(world.delivery.length >= 150);
  assert.ok(world.tableBooking.length >= 100);
});

test("ids are unique and references exist", () => {
  const ids = new Set<string>();
  for (const key of WORLD_KEYS) {
    for (const row of world[key] as { id?: string }[]) {
      assert.ok(!ids.has(row.id!), `duplicate ${row.id}`);
      ids.add(row.id!);
    }
  }
  const refs = ["tableId", "orderId", "customerId", "menuItemId", "ingredientId", "supplierId", "diningSessionId", "riderId", "purchaseOrderId"];
  for (const key of WORLD_KEYS) {
    for (const row of world[key] as Record<string, unknown>[]) {
      for (const ref of refs) if (row[ref]) assert.ok(ids.has(row[ref] as string), `${key}.${ref} -> ${row[ref]}`);
    }
  }
});

test("bills, payments and loyalty reconcile", () => {
  for (const order of world.order) {
    const items = world.orderItem.filter((i) => i.orderId === order.id);
    assert.equal(sum(items.map((i) => Number(i.unitPrice) * i.quantity!)), Number(order.subtotal));
    assert.equal(sum([Number(order.subtotal), -Number(order.discountAmount), Number(order.taxAmount), Number(order.serviceCharge), Number(order.deliveryFee)]), Number(order.totalAmount));
    const payments = world.payment.filter((p) => p.orderId === order.id);
    const paid = sum(payments.filter((p) => p.status === "SUCCEEDED").map((p) => Number(p.amount)));
    assert.ok(paid <= Number(order.totalAmount) + 0.001, "overpaid");
    if (order.status === "COMPLETED" && !payments.some((p) => p.status === "REFUNDED")) assert.equal(paid, Number(order.totalAmount));
    for (const at of [order.approvedAt, order.readyAt, order.servedAt, order.completedAt]) {
      if (at) assert.ok(at >= order.createdAt! && at <= now, "impossible timestamp");
    }
  }
  for (const customer of world.customer) {
    assert.equal(sum(world.loyaltyTransaction.filter((t) => t.customerId === customer.id).map((t) => t.pointsDelta)), customer.loyaltyPoints);
    assert.ok(customer.loyaltyPoints! >= 0);
  }
});

test("stock never goes negative and matches its history", () => {
  for (const ingredient of world.ingredient) {
    const movements = world.stockMovement.filter((m) => m.ingredientId === ingredient.id && m.type !== "RESERVATION");
    assert.ok(movements.every((m) => Number(m.balanceAfter) >= 0), `${ingredient.name} went negative`);
    const onHand = sum(world.ingredientBatch.filter((b) => b.ingredientId === ingredient.id).map((b) => Number(b.remaining)));
    assert.equal(onHand, sum(movements.map((m) => Number(m.quantity))));
    assert.ok(Number(ingredient.reserved) <= onHand, `${ingredient.name} over-reserved`);
  }
});

test("each order line is deducted once and only when cooked or held", () => {
  const status = new Map(world.order.map((o) => [o.id, o.status]));
  assert.equal(new Set(world.orderStock.map((s) => s.orderItemId)).size, world.orderStock.length);
  for (const record of world.orderStock) {
    assert.equal(record.state === "RESERVED", status.get(record.orderId) === "APPROVED");
    assert.ok(!["CANCELLED", "PENDING_APPROVAL"].includes(status.get(record.orderId)!));
  }
});

test("floor, sessions and bookings agree", () => {
  const open = world.diningSession.filter((s) => s.status === "OPEN");
  assert.equal(new Set(open.map((s) => s.tableId)).size, open.length);
  for (const table of world.table) {
    assert.equal(table.status === "OCCUPIED", open.some((s) => s.tableId === table.id));
  }
  const slots = world.tableBooking.filter((b) => b.reservedFor && b.status === "CONFIRMED");
  for (const booking of slots) {
    assert.ok(booking.partySize! <= world.table.find((t) => t.number === booking.tableNumber)!.capacity!);
  }
});

test("demo data uses only unreachable contacts", () => {
  const text = JSON.stringify(world);
  assert.ok((text.match(/[\w.+-]+@[\w.-]+/g) ?? []).every((email) => email.endsWith("@demo.tableos.invalid")));
  assert.ok((text.match(/\+\d{10,}/g) ?? []).every((phone) => phone.startsWith("+92000")));
});

test("choosing a module brings what it depends on", () => {
  assert.deepEqual(resolveModules(["delivery"]).map((m) => m.id), ["stations", "staff", "tables", "menu", "orders", "delivery"]);
  assert.equal(resolveModules([]).length, DEMO_MODULES.length);
});

test("demo books balance and cover every finance area", () => {
  assert.ok(world.expense.length >= 250, `${world.expense.length} expenses`);
  for (const entry of world.journalEntry) {
    const lines = world.journalLine.filter((l) => l.entryId === entry.id);
    assert.equal(sum(lines.map((l) => Number(l.debit))), sum(lines.map((l) => Number(l.credit))), entry.description);
  }
  assert.ok(world.cashSession.some((s) => Number(s.counted) < Number(s.expected)), "no shortage");
  assert.ok(world.cashSession.some((s) => Number(s.counted) > Number(s.expected)), "no surplus");
  assert.ok(world.recurringExpense.length && world.budget.length && world.expense.some((e) => e.status === "PENDING_APPROVAL"));
});

test("demo expenses and budgets use real accounts", () => {
  const codes = new Set(world.financeAccount.map((a) => a.code));
  for (const expense of world.expense) assert.ok(codes.has(expense.categoryCode), `${expense.title} -> ${expense.categoryCode}`);
  for (const plan of world.recurringExpense) assert.ok(codes.has(plan.categoryCode), plan.title);
});

test("points, levels and vouchers follow from the orders", () => {
  const entries = Map.groupBy(world.loyaltyEntry, (e) => e.customerId);
  assert.equal(world.loyaltyEntry.length, world.loyaltyTransaction.length);
  for (const customer of world.customer) {
    const mine = entries.get(customer.id!) ?? [];
    assert.equal(mine.reduce((s, e) => s + e.remaining!, 0), customer.loyaltyPoints, "unspent points");
    let balance = 0;
    for (const entry of mine) {
      assert.equal(entry.balanceBefore, balance);
      balance = entry.balanceAfter;
    }
    assert.equal(balance, customer.loyaltyPoints);
  }
  for (const order of world.order.filter((o) => Number(o.discountAmount) > 0)) {
    assert.equal(sum(world.orderBenefit.filter((b) => b.orderId === order.id).map((b) => Number(b.amount))), Number(order.discountAmount));
  }
  assert.equal(new Set(world.loyaltyEntry.map((e) => e.key)).size, world.loyaltyEntry.length);
  for (const voucher of world.voucher) assert.equal(voucher.status === "USED" || voucher.status === "HELD", !!voucher.orderId);
});

test("demo loyalty has something for every screen", () => {
  const levels = new Set(world.membership.map((m) => m.levelId));
  assert.ok(levels.size >= 4, `${levels.size} levels in use`);
  const types = new Set(world.loyaltyEntry.map((e) => e.type));
  for (const type of ["EARNED", "RESERVED", "RELEASED", "REDEEMED", "REVERSED", "REFERRAL_BONUS", "CAMPAIGN_BONUS", "ADJUSTMENT"]) assert.ok(types.has(type), `no ${type}`);
  assert.ok(world.loyaltyEntry.some((e) => e.remaining! > 0 && e.expiresAt && Number(e.expiresAt) < now.getTime() + 14 * 86_400_000), "no expiring points");
  assert.ok(world.referral.some((r) => r.status === "QUALIFIED") && world.referral.some((r) => r.status === "JOINED"));
  assert.ok(world.voucher.some((v) => v.source === "STAMP") && world.voucher.some((v) => v.source === "RECOVERY"));
  assert.ok(world.membership.some((m) => m.birthMonth) && world.marketingMessage.some((m) => m.status === "SENT") && world.demoMessage.length);
  assert.equal(new Set(world.campaign.map((c) => c.status)).size, 6);
  const allowed = new Set(world.marketingConsent.filter((c) => c.granted).map((c) => `${c.customerId}:${c.channel}`));
  for (const m of world.marketingMessage.filter((m) => m.status === "SENT")) assert.ok(allowed.has(`${m.customerId}:${m.channel}`), "sent without permission");
});

test("points still work when loyalty is left out", () => {
  const plain = buildWorld({ restaurantId: "demo1", counts: DEMO_PRESETS.small, days: 30, now, rng: new SeededRandom("unit"), accounts: [], taxRate: 5, serviceRate: 2.5 }, undefined, ["loyalty", "campaigns"]).world;
  assert.ok(plain.loyaltyTransaction.length && !plain.loyaltyEntry.length && !plain.campaign.length);
});

test("small demos have no two rewards, offers or cards with one name", () => {
  const small = build("small", "unit", 90);
  for (const rows of [small.loyaltyReward, small.stampCard, small.membershipLevel, small.customerSegment, small.messageTemplate, small.automation]) {
    assert.equal(new Set((rows as { name: string }[]).map((r) => r.name)).size, rows.length);
  }
});
