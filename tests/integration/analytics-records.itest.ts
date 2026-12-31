import "./env";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import type { UserRole } from "@prisma/client";
import { PRICE_DEFAULTS } from "@/lib/analytics/simulator";
import { addDays, localDay } from "@/lib/finance/period";
import { prisma } from "@/lib/prisma";
import { RESOURCES } from "@/services/analytics";
import type { Actor } from "@/services/analytics/context";
import { scanAlerts } from "@/services/analytics/alerts.service";
import { runDueReports, type Result } from "@/services/analytics/schedules.service";
import { savedReport, savedReports } from "@/services/analytics/reports.service";
import { targetRows } from "@/services/analytics/targets.service";
import { analyticsWorld, at, removeAnalyticsWorlds, ZONE, type AnalyticsWorld } from "./analytics-world";

const today = localDay(new Date(), ZONE);
const realFetch = globalThis.fetch;
let w: AnalyticsWorld, other: AnalyticsWorld;
/** Stands in for the mail service. Nothing may leave this computer. */
let mails: { to: string; subject: string; attachments: { filename: string; content: string }[] }[] = [];
let answers: number[] = [];

const run = async (actor: Actor, resource: string, action: string, body: unknown) => (await RESOURCES[resource].actions![action].run(actor, body)) as { id: string };
const definition = { dataset: "sales", metrics: ["net", "orders"], dimension: "channel", filters: {}, period: { key: "last_3_months" }, chart: "bars" };
async function colleague(role: UserRole, world = w): Promise<Actor> {
  const user = await prisma.user.create({ data: { restaurantId: world.restaurantId, name: role, email: `${role.toLowerCase()}-${world.slug}@example.test`, passwordHash: "-", role } });
  return { ...world.actorOf(role, user.id), name: role, email: user.email };
}

before(async () => {
  process.env.EMAIL_PROVIDER = "resend";
  process.env.RESEND_API_KEY = "test-key";
  process.env.EMAIL_FROM = "reports@example.invalid";
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.match(String(url), /^https:\/\/api\.resend\.com\//, "no other service may be called");
    const status = answers.shift() ?? 200;
    if (status === 200) { const mail = JSON.parse(String(init?.body)); mails.push({ ...mail, to: [mail.to].flat()[0] }); }
    return Response.json(status === 200 ? { id: "mail" } : { name: "application_error", message: "Down" }, { status });
  }) as typeof fetch;
  w = await analyticsWorld("records", { books: true });
  other = await analyticsWorld("records-other", { books: true });
  const dish = await w.dish("Karahi", 1000);
  for (let i = 1; i <= 35; i++) for (let n = 0; n < 6; n++) await w.sell({ lines: [{ dish, price: 1000, cost: 400 }], at: at(addDays(today, -i), 13 + n) });
});
beforeEach(() => { mails = []; answers = []; });
after(async () => { globalThis.fetch = realFetch; await removeAnalyticsWorlds([w.restaurantId, other.restaurantId]); await prisma.$disconnect(); });

test("a target can be added, changed and deleted, and only inside its own restaurant", async () => {
  const goal = { name: "Goal", metric: "NET_SALES", value: 60_000, startDay: addDays(today, -10), endDay: addDays(today, -1) };
  await run(w.owner, "targets", "save", goal);
  const [row] = await targetRows(w.owner);
  assert.deepEqual([row.actual, row.progress, row.state], [60_000, 100, "REACHED"]);
  await run(w.owner, "targets", "save", { ...goal, id: row.id, value: 80_000 });
  assert.deepEqual((await targetRows(w.owner)).map((t) => [t.value, t.progress, t.state]), [[80_000, 75, "MISSED"]]);
  await assert.rejects(run(other.owner, "targets", "save", { ...goal, id: row.id }), /no longer exists/);
  await assert.rejects(run(other.owner, "targets", "remove", { id: row.id }), /no longer exists/);
  await assert.rejects(run(w.owner, "targets", "save", { ...goal, endDay: addDays(today, -20) }));
  await run(w.owner, "targets", "remove", { id: row.id });
  assert.equal((await targetRows(w.owner)).length, 0);
});

test("a saved report keeps its settings and is checked again each time it is opened", async () => {
  const manager = await colleague("MANAGER");
  const { id } = await run(w.owner, "reports", "save", { name: "Sales", shared: true, definition });
  assert.deepEqual((await savedReport(w.owner, id)).definition, definition);
  assert.equal((await savedReports(manager)).length, 1);
  await assert.rejects(run(manager, "reports", "save", { id, name: "Mine now", definition }), /Only the person who made/);
  const copy = await run(manager, "reports", "duplicate", { id });
  await run(manager, "reports", "save", { id: copy.id, name: "Changed", definition: { ...definition, dimension: "week" } });
  assert.equal((await savedReport(manager, copy.id)).definition.dimension, "week");
  await run(manager, "reports", "remove", { id: copy.id });

  const costs = await run(w.owner, "reports", "save", { name: "Costs", shared: true, definition: { ...definition, dataset: "finance", metrics: ["operating"], dimension: "month" } });
  const waiter = await colleague("WAITER");
  await assert.rejects(savedReport(waiter, costs.id), /may not open/);
  await assert.rejects(savedReport(waiter, id), /may not open/);
  await assert.rejects(run(waiter, "reports", "run", { definition }));
  await assert.rejects(savedReport(other.owner, id), /no longer exists/);
  const table = (await run(w.owner, "reports", "run", { definition }) as unknown as { sheet: { tables: { total: { net: number; orders: number } }[] } }).sheet.tables[0];
  assert.deepEqual([table.total.net, table.total.orders], [210_000, 210]);
});

test("a private report stays private", async () => {
  const { id } = await run(w.owner, "reports", "save", { name: "Private", shared: false, definition });
  await assert.rejects(savedReport(await colleague("ACCOUNTANT"), id), /no longer exists/);
});

test("scenarios are saved, copied and deleted without touching the menu", async () => {
  const menu = () => prisma.menuItem.findMany({ where: { restaurantId: w.restaurantId } });
  const before = await menu();
  const { id } = await run(w.owner, "scenarios", "save", { kind: "PRICE", name: "Raise", input: { ...PRICE_DEFAULTS, dish: "Karahi", price: 1000, newPrice: 1200, ingredientCost: 400 } });
  const copy = await run(w.owner, "scenarios", "duplicate", { id });
  await assert.rejects(run(other.owner, "scenarios", "remove", { id }), /no longer exists/);
  await assert.rejects(run(w.owner, "scenarios", "save", { kind: "PRICE", name: "Bad", input: { newPrice: -5 } }));
  await run(w.owner, "scenarios", "remove", { id: copy.id });
  assert.equal(await prisma.savedScenario.count({ where: { restaurantId: w.restaurantId } }), 1);
  assert.deepEqual(await menu(), before);
});

test("an unusual day is reported once and keeps its review", async () => {
  await w.move("WASTAGE", -5000, 5000, at(addDays(today, -1), 20));
  assert.ok(await scanAlerts(w.restaurantId) >= 1);
  assert.equal(await scanAlerts(w.restaurantId), 0, "a second look finds nothing new");
  const alert = await prisma.businessAlert.findFirstOrThrow({ where: { restaurantId: w.restaurantId, rule: "WASTAGE" } });
  assert.equal(Number(alert.current), 5000);
  const review = (to: string, note?: string, actor = w.owner) => run(actor, "alerts", "review", { id: alert.id, to, note });
  await assert.rejects(review("ACKNOWLEDGED", undefined, other.owner), /no longer exists/);
  await review("ACKNOWLEDGED");
  await review("INVESTIGATING");
  await assert.rejects(review("RESOLVED"), /short note/);
  await review("RESOLVED", "The freezer was off");
  await assert.rejects(review("ACKNOWLEDGED"), /already/);
  await scanAlerts(w.restaurantId);
  const later = await prisma.businessAlert.findUniqueOrThrow({ where: { id: alert.id } });
  assert.deepEqual([later.status, later.note, (later.history as unknown[]).length], ["RESOLVED", "The freezer was off", 3]);
});

const plan = { name: "Daily", frequency: "DAILY", hour: 8, weekday: 1, monthDay: 1, sections: ["sales.overview"], channels: ["EMAIL"] };
const schedule = async (name: string, people: Actor[], more: object = {}) => {
  await run(w.owner, "schedules", "save", { ...plan, name, recipientIds: people.map((p) => p.userId), ...more });
  const row = await prisma.reportSchedule.findFirstOrThrow({ where: { restaurantId: w.restaurantId, name } });
  const send = (minutes = 1) => runDueReports(w.restaurantId, new Date(row.nextRunAt!.getTime() + minutes * 60_000));
  const last = async () => { const r = await prisma.reportRun.findFirstOrThrow({ where: { scheduleId: row.id }, orderBy: { createdAt: "desc" } }); return { ...r, results: r.results as unknown as Result[] }; };
  return { row, send, last, stop: () => run(w.owner, "schedules", "remove", { id: row.id }) };
};

test("a due report goes out once with a PDF, however often and at once it is run", async () => {
  const s = await schedule("Once", [w.owner]);
  assert.deepEqual(await s.send(-5), { queued: 0, sent: 0 });
  await Promise.all([s.send(), s.send(), s.send()]);
  await s.send(30);
  assert.equal(mails.length, 1, JSON.stringify((await s.last()).results));
  assert.equal(mails[0].to, (await prisma.user.findUniqueOrThrow({ where: { id: w.userId } })).email);
  assert.match(mails[0].attachments[0].filename, /\.pdf$/);
  assert.ok(Buffer.from(mails[0].attachments[0].content, "base64").toString("latin1").startsWith("%PDF-"));
  assert.equal((await s.last()).status, "SENT");
  await s.stop();
});

test("a failed message is tried again, a delivered one is not, and it stops after four tries", async () => {
  const manager = await prisma.user.findFirstOrThrow({ where: { restaurantId: w.restaurantId, role: "MANAGER" } });
  const s = await schedule("Retry", [w.owner, w.actorOf("MANAGER", manager.id)]);
  answers = [200, 500];
  await s.send();
  assert.deepEqual([(await s.last()).status, mails.length], ["RETRY", 1], JSON.stringify((await s.last()).results));
  for (let i = 0; i < 5; i++) { answers = [500]; await prisma.reportRun.updateMany({ where: { scheduleId: s.row.id }, data: { nextTryAt: new Date(0) } }); await s.send(2 + i); }
  const run = await s.last();
  assert.deepEqual([run.status, run.attempts, mails.length], ["PARTLY", 4, 1]);
  assert.deepEqual(run.results.map((r) => r.state), ["SENT", "FAILED"]);
  await s.stop();
});

test("someone who loses the right to a report stops getting it", async () => {
  const manager = await prisma.user.findFirstOrThrow({ where: { restaurantId: w.restaurantId, role: "MANAGER" } });
  const s = await schedule("Rights", [w.owner, w.actorOf("MANAGER", manager.id)]);
  await prisma.user.update({ where: { id: manager.id }, data: { role: "WAITER" } });
  await s.send();
  assert.equal(mails.length, 1);
  assert.deepEqual((await s.last()).results.map((r) => r.state), ["SENT", "SKIPPED"]);
  await s.stop();
  await prisma.user.update({ where: { id: manager.id }, data: { role: "MANAGER" } });
});

test("a paused schedule sends nothing, and strangers cannot be chosen", async () => {
  const s = await schedule("Paused", [w.owner]);
  await run(w.owner, "schedules", "pause", { id: s.row.id, active: false });
  assert.deepEqual(await s.send(), { queued: 0, sent: 0 });
  assert.equal(mails.length, 0);
  await assert.rejects(run(w.owner, "schedules", "save", { ...plan, recipientIds: [other.userId] }), /cannot receive/);
  await assert.rejects(run(other.owner, "schedules", "remove", { id: s.row.id }), /no longer exists/);
  await s.stop();
});

test("a role without access can neither schedule nor read", async () => {
  const waiter = w.actorOf("WAITER");
  await assert.rejects(run(waiter, "schedules", "save", { ...plan, recipientIds: [w.userId] }));
  await assert.rejects(run(waiter, "targets", "save", { name: "x", metric: "NET_SALES", value: 1, startDay: today, endDay: today }));
});

test("goals and reports of the first version are taken over once", async () => {
  const hub = {
    targets: [{ id: "t1", name: "Old goal", metric: "ORDER_COUNT", targetValue: 500, startDate: "2026-12-01", endDate: "2026-12-31" }, { id: "t2", metric: "NET_SALES", targetValue: "broken" }],
    savedReports: [{ id: "r1", name: "Old report", metric: "Net Sales", dimension: "Order Channel" }, { id: "r2", name: "No match", metric: "Net Sales", dimension: "Product" }],
  };
  await prisma.restaurant.update({ where: { id: other.restaurantId }, data: { alertThresholds: { analyticsHub: hub } } });
  const block = readFileSync("prisma/phase09.sql", "utf8").match(/DO \$\$\s*DECLARE\s+home RECORD;[\s\S]*?END;\s*\$\$;/)![0];
  for (let i = 0; i < 2; i++) await prisma.$executeRawUnsafe(block);
  assert.deepEqual((await targetRows(other.owner)).map((t) => [t.name, t.metric, t.value]), [["Old goal", "ORDERS", 500]]);
  assert.deepEqual((await savedReports(other.owner)).map((r) => [r.name, r.definition.metrics, r.definition.dimension]), [["Old report", ["net"], "channel"]]);
});
