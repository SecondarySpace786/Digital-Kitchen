import "./env";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Draft } from "@/lib/ai/answer";
import { readAiSettings } from "@/lib/ai/settings";
import { prisma } from "@/lib/prisma";
import { answerQuestion } from "@/services/ai/assistant.service";
import { cancel, confirm } from "@/services/ai/actions.service";
import type { Actor } from "@/services/inventory/context";
import { analyticsWorld, removeAnalyticsWorlds, type AnalyticsWorld } from "./analytics-world";

let w: AnalyticsWorld, other: AnalyticsWorld;
before(async () => { [w, other] = await Promise.all([analyticsWorld("act", { books: true }), analyticsWorld("act2")]); });
after(async () => { await prisma.purchaseOrder.deleteMany({ where: { restaurantId: w.restaurantId } }); await removeAnalyticsWorlds([w.restaurantId, other.restaurantId]); await prisma.$disconnect(); });

const settings = { ...readAiSettings(null), geminiHelp: false };
const ask = (question: string, actor: Actor = w.owner) => answerQuestion(actor, settings, { question, path: "/dashboard" }, "https://site.example");
const draft = async (question: string): Promise<Draft> => { const answer = await ask(question); assert.ok(answer.draft, answer.text); return answer.draft; };
const expenses = () => prisma.expense.findMany({ where: { restaurantId: w.restaurantId }, orderBy: { createdAt: "desc" } });
const pickFirst = (d: Draft, key: string) => d.fields.find((f) => f.key === key)!.options![0].value;

test("an expense is saved only after it is confirmed, with the edited amount", async () => {
  const prepared = await draft("Add expense 5000 for electricity");
  assert.equal(prepared.values.amount, 5000);
  assert.equal((await expenses()).length, 0);
  const done = await confirm(w.owner, prepared.id, { ...prepared.values, categoryCode: prepared.values.categoryCode || pickFirst(prepared, "categoryCode"), amount: 5500 });
  assert.equal(done.state, "DONE");
  const [saved, ...more] = await expenses();
  assert.equal(more.length, 0);
  assert.equal(Number(saved.amount), 5500);
  assert.equal(await prisma.staffActivityLog.count({ where: { restaurantId: w.restaurantId, entityType: "AiAction", entityId: prepared.id } }), 1);
});

test("ten confirmations at once make one expense", async () => {
  const before = (await expenses()).length;
  const prepared = await draft("Add expense 700 for cleaning");
  const values = { ...prepared.values, categoryCode: prepared.values.categoryCode || pickFirst(prepared, "categoryCode") };
  const results = await Promise.allSettled(Array.from({ length: 10 }, () => confirm(w.owner, prepared.id, values)));
  assert.ok(results.some((r) => r.status === "fulfilled"));
  assert.equal((await expenses()).length, before + 1);
  await confirm(w.owner, prepared.id, values);
  assert.equal((await expenses()).length, before + 1);
});

test("a cancelled, expired or foreign draft changes nothing", async () => {
  const before = (await expenses()).length;
  const values = (d: Draft) => ({ ...d.values, categoryCode: pickFirst(d, "categoryCode") });
  const cancelled = await draft("Add expense 100 for tea");
  assert.equal((await cancel(w.owner, cancelled.id)).state, "CANCELLED");
  await assert.rejects(confirm(w.owner, cancelled.id, values(cancelled)), /already handled/);

  const late = await draft("Add expense 100 for tea");
  await prisma.aiAction.update({ where: { id: late.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await assert.rejects(confirm(w.owner, late.id, values(late)), /older than 15 minutes/);

  const mine = await draft("Add expense 100 for tea");
  const colleague = await prisma.user.create({ data: { restaurantId: w.restaurantId, role: "OWNER", name: "Second", email: `second-${w.restaurantId}@example.invalid`, passwordHash: "-" } });
  for (const stranger of [w.actorOf("OWNER", colleague.id), other.owner, { ...w.owner, restaurantId: other.restaurantId }]) await assert.rejects(confirm(stranger as Actor, mine.id, values(mine)), /no longer exists/);
  // The role was changed between preparing and confirming.
  await assert.rejects(confirm(w.actorOf("WAITER"), mine.id, values(mine)), /can no longer/);
  await assert.rejects(confirm({ ...w.owner, previewLabel: "Owner" } as Actor, mine.id, values(mine)), /previewed role/);
  assert.equal((await expenses()).length, before);
});

test("wrong values are refused and can be corrected", async () => {
  const before = (await expenses()).length;
  const prepared = await draft("Add expense 300 for ice");
  const right = { ...prepared.values, categoryCode: pickFirst(prepared, "categoryCode") };
  await assert.rejects(confirm(w.owner, prepared.id, { ...right, amount: -5 }));
  await assert.rejects(confirm(w.owner, prepared.id, { ...right, categoryCode: "9999-made-up" }));
  assert.equal((await expenses()).length, before);
  assert.equal((await confirm(w.owner, prepared.id, right)).state, "DONE");
});

test("an action that cannot be completed yet says what is missing", async () => {
  assert.match((await ask("create purchase order 5 kg rice", other.owner)).text, /needs at least one supplier/);
});

test("a waiter cannot prepare an expense", async () => {
  const answer = await ask("Add expense 5000 for electricity", w.actorOf("WAITER"));
  assert.equal(answer.draft, undefined);
});

test("supplier, purchase order, dish, availability, combo, booking and complaint each reach their own table", async () => {
  const { restaurantId } = w, where = { restaurantId };
  const supplier = await draft("add supplier Karachi Meats");
  assert.equal((await confirm(w.owner, supplier.id, { ...supplier.values, phone: "03001234567" })).state, "DONE");
  const { id: supplierId } = await prisma.supplier.findFirstOrThrow({ where: { ...where, name: { contains: "Karachi", mode: "insensitive" } } });

  const chicken = await w.ingredient("Chicken", "g", 0.5);
  const order = await draft("create purchase order 10 kg chicken");
  assert.deepEqual([order.values.quantity, order.values.ingredientId], [10, chicken]);
  await confirm(w.owner, order.id, { ...order.values, supplierId, unitPrice: 520 });
  assert.equal(await prisma.purchaseOrder.count({ where }), 1);

  const dish = await draft("add dish Zinger Burger 650");
  await confirm(w.owner, dish.id, { ...dish.values, categoryId: w.categoryId });
  const zinger = await prisma.menuItem.findFirstOrThrow({ where: { ...where, name: { contains: "Zinger", mode: "insensitive" } } });
  assert.equal(Number(zinger.basePrice), 650);

  const out = await draft("mark zinger sold out");
  assert.equal(out.values.itemId, zinger.id);
  await confirm(w.owner, out.id, out.values);
  assert.equal((await prisma.menuItem.findUniqueOrThrow({ where: { id: zinger.id } })).isAvailable, false);
  await prisma.menuItem.update({ where: { id: zinger.id }, data: { isAvailable: true } });

  const fries = await w.dish("Fries", 200);
  const combo = await draft("create combo zinger and fries 800");
  await confirm(w.owner, combo.id, { ...combo.values, first: zinger.id, second: fries });
  assert.equal(await prisma.comboDeal.count({ where }), 1);

  await prisma.table.create({ data: { restaurantId, number: "1", capacity: 4 } });
  const booking = await draft("book a reservation for Ali tomorrow");
  await confirm(w.owner, booking.id, { ...booking.values, guestPhone: "03001234567" });
  assert.equal(await prisma.tableBooking.count({ where }), 1);

  const complaint = await draft("record complaint cold food");
  await confirm(w.owner, complaint.id, complaint.values);
  assert.equal(await prisma.complaint.count({ where }), 1);
});

test("nothing of the other restaurant can be used in a draft", async () => {
  const foreign = await other.dish("Foreign", 100);
  const prepared = await draft("mark fries sold out");
  await assert.rejects(confirm(w.owner, prepared.id, { ...prepared.values, itemId: foreign }));
  assert.equal((await prisma.menuItem.findUniqueOrThrow({ where: { id: foreign } })).isAvailable, true);
});
