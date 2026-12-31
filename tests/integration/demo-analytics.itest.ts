import "./env";
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { addDays, localDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { scanAlerts } from "@/services/analytics/alerts.service";
import { openTab } from "@/services/analytics/sheets.service";
import { savedReports } from "@/services/analytics/reports.service";
import { targetRows } from "@/services/analytics/targets.service";
import { demoEnv, type DemoEnv } from "@/services/demo/events";
import { generateDemo, generateSchema, resetDemo } from "@/services/demo/generate.service";
import { runScenario } from "@/services/demo/scenarios";
import { createWorkspace } from "@/services/demo/workspace.service";

const ZONE = "Asia/Karachi";
let id: string, env: DemoEnv, untouched: number;
const others = () => prisma.order.count({ where: { restaurantId: { not: id } } });
before(async () => {
  const owner = await prisma.user.create({ data: { name: "Demo test owner", email: `demo-analytics-${Date.now()}@example.invalid`, passwordHash: "x", role: "OWNER" } });
  id = (await createWorkspace(owner.id)).restaurantId;
  await generateDemo(id, generateSchema.parse({ preset: "small", range: "90d" }));
  env = await demoEnv(id);
  untouched = await others();
});
after(async () => { await resetDemo(id); await prisma.$disconnect(); });

const today = () => localDay(new Date(), ZONE);
const run = (name: string) => runScenario(id, `analytics-${name}`);
async function open(page: string, tab: string, from = today(), to = from) {
  return (await openTab(env.viewer as never, page, tab, new URLSearchParams({ period: "custom", from, to }))).sheet;
}
const card = (sheet: Awaited<ReturnType<typeof open>>, key: string) => Number(sheet.cards.find((c) => c.key === key)?.value ?? 0);
const net = async (from = today(), to = from) => card(await open("sales", "overview", from, to), "net");
const has = async (rule: string) => { await scanAlerts(id); return prisma.businessAlert.count({ where: { restaurantId: id, rule } }); };

/** Sales, the ledger, stock and expenses must still tell the same story. */
async function agrees(what: string) {
  const checks = (await open("profit", "overview", addDays(today(), -29), today())).tables.find((t) => t.id === "check")!;
  const wrong = checks.rows.filter((r) => !r.ok);
  assert.deepEqual(wrong, [], what);
}

test("generated history has goals, reports and matching books", async () => {
  await agrees("fresh data");
  assert.equal((await savedReports(env.viewer as never)).length, 3);
  assert.equal((await targetRows(env.viewer as never)).length, 4);
  assert.equal(await prisma.reportSchedule.count({ where: { restaurantId: id } }), 1);
});

test("busy day raises sales, orders, payments and stock use together", async () => {
  const before = await net();
  await run("busy-day");
  assert.ok((await net()) > before);
  const payments = await open("sales", "payments");
  assert.ok(payments.cards.length > 0);
  assert.equal(await prisma.ingredientBatch.count({ where: { restaurantId: id, remaining: { lt: 0 } } }), 0);
  await agrees("busy day");
});

test("growth and decline change the comparison, not only one page", async () => {
  const week: [string, string] = [addDays(today(), -7), addDays(today(), -1)], last: [string, string] = [addDays(today(), -14), addDays(today(), -8)];
  const [a, b] = [await net(...week), await net(...last)];
  await run("growth");
  assert.ok((await net(...week)) > a * 1.1);
  await run("decline");
  assert.ok((await net(...last)) > b * 1.2);
  await agrees("growth and decline");
});

test("a slow day is noticed", async () => { await run("slow-day"); assert.ok(await has("SALES_DROP")); await agrees("slow day"); });

test("dearer ingredients reach the supplier page", async () => {
  await run("price-rise");
  const sheet = await open("operations", "suppliers", addDays(today(), -60), today());
  assert.ok(sheet.tables.some((t) => t.rows.some((r) => Number(r.change) > 15)), "a price change above 15%");
  await agrees("price rise");
});

test("shortage and waste", async () => {
  await run("shortage");
  await run("wastage");
  assert.ok(await has("WASTAGE"));
  await agrees("waste");
});

test("refunds lower net sales and raise an alert", async () => {
  const before = card(await open("sales", "overview"), "refund");
  await run("refunds");
  assert.ok(card(await open("sales", "overview"), "refund") > before);
  assert.ok(await has("REFUNDS"));
  await agrees("refunds");
});

test("a large expense lowers operating profit by its amount", async () => {
  const before = card(await open("profit", "overview"), "operating");
  await run("expense");
  assert.equal(Math.round(before - card(await open("profit", "overview"), "operating")), 250_000);
  await agrees("expense");
});

test("campaign, late deliveries and complaints reach their pages", async () => {
  const count = async (page: string, tab: string, key: string) => card(await open(page, tab, addDays(today(), -1), today()), key);
  const [messages, complaints] = [await prisma.marketingMessage.count({ where: { restaurantId: id } }), await count("customers", "complaints", "total")];
  await run("campaign");
  await run("delay");
  await run("complaints");
  assert.ok((await prisma.marketingMessage.count({ where: { restaurantId: id } })) > messages);
  assert.ok((await count("customers", "complaints", "total")) > complaints);
  assert.ok((await prisma.deliveryJob.count({ where: { restaurantId: id, deliveredAt: null, promisedTo: { lt: new Date() } } })) >= 3);
});

test("the monthly goal is reached", async () => {
  await run("target");
  const goal = (await targetRows(env.viewer as never)).find((t) => t.name === "Monthly goal (demo)");
  assert.equal(goal?.state, "REACHED");
});

test("the next day keeps every figure and starts empty", async () => {
  const [day, books] = [await net(), card(await open("profit", "overview"), "operating")];
  const alerts = await prisma.businessAlert.count({ where: { restaurantId: id } });
  await run("next-day");
  const yesterday = addDays(today(), -1);
  assert.equal(await net(yesterday), day);
  assert.equal(card(await open("profit", "overview", yesterday), "operating"), books);
  assert.equal(await net(), 0);
  assert.equal(await prisma.businessAlert.count({ where: { restaurantId: id } }), alerts);
  await agrees("next day");
});

test("no other restaurant was touched", async () => assert.equal(await others(), untouched));
