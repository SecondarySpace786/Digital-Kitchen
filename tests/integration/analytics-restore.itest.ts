import "./env";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { parseBackup, buildZip } from "@/lib/backup/archive";
import { encrypt } from "@/lib/backup/crypto";
import { ENTITIES } from "@/lib/backup/registry";
import { settingsSchema } from "@/lib/analytics/settings";
import { prisma } from "@/lib/prisma";
import { runDueReports } from "@/services/analytics/schedules.service";
import { createBackup, readStoredBackup } from "@/services/backup.service";
import { restoreRequestSchema, runRestore, saveUploadPart, type Actor } from "@/services/restore.service";
import { analyticsWorld, removeAnalyticsWorlds, type AnalyticsWorld } from "./analytics-world";
import { OWNER_PASSWORD } from "./fixture";

const PASSWORD = "backup-pass-123";
const tables = ["analyticsSettings", "savedReport", "businessTarget", "savedScenario", "businessAlert", "reportSchedule", "reportRun", "reportExport"] as const;
const ids: string[] = [];
let w: AnalyticsWorld, actor: Actor, bytes: Uint8Array;

const own = (world: AnalyticsWorld): Actor => ({ restaurantId: world.restaurantId, userId: world.userId, role: "OWNER" });
const count = async (restaurantId: string) => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, await (prisma[t] as unknown as { count: (q: object) => Promise<number> }).count({ where: { restaurantId } })])));
const everyOne = Object.fromEntries(tables.map((t) => [t, t === "reportRun" ? 2 : 1]));
async function restore(to: Actor, file: Uint8Array, extra: object) {
  const uploadId = randomBytes(16).toString("hex");
  for (let i = 0; i * 1024 * 1024 < file.length; i++) await saveUploadPart(to.restaurantId, uploadId, i, file.subarray(i * 1024 * 1024, (i + 1) * 1024 * 1024));
  return runRestore(to, restoreRequestSchema.parse({ uploadId, accountPassword: OWNER_PASSWORD, ...extra }));
}
async function world(tag: string) { const made = await analyticsWorld(tag); ids.push(made.restaurantId); return made; }

before(async () => {
  process.env.AUTH_SECRET ||= "test-secret";
  w = await world("arestore");
  actor = own(w);
  const { restaurantId, userId } = w;
  const base = { restaurantId, createdById: userId, createdByName: "Owner" };
  await prisma.analyticsSettings.create({ data: { restaurantId, settings: { forecast: { safetyPercent: 25 } } } });
  await prisma.savedReport.create({ data: { ...base, name: "Sales", definition: { dataset: "sales", metrics: ["net"], dimension: "day", filters: {}, period: { key: "this_month" }, chart: "columns" } } });
  await prisma.businessTarget.create({ data: { restaurantId, name: "Goal", metric: "NET_SALES", value: 2_000_000, startDay: "2026-12-01", endDay: "2026-12-31" } });
  await prisma.savedScenario.create({ data: { ...base, kind: "PRICE", name: "Raise", input: { price: 1200 } } });
  await prisma.businessAlert.create({ data: { restaurantId, rule: "WASTAGE", dedupeKey: "WASTAGE:2026-12-05", title: "Waste", severity: "WARNING", explanation: "More waste", advice: "Look", unit: "MONEY", day: "2026-12-05", current: 500, status: "RESOLVED", note: "Freezer", evidence: [], history: [{ at: "2026-12-06", by: "Owner", from: "OPEN", to: "RESOLVED", note: "Freezer" }] } });
  const schedule = await prisma.reportSchedule.create({ data: { ...base, name: "Daily", frequency: "DAILY", hour: 8, sections: ["sales.overview"], channels: ["EMAIL"], recipientIds: [userId], active: true, nextRunAt: new Date(0) } });
  const run = { restaurantId, scheduleId: schedule.id, periodTo: "2026-12-05", results: [{ name: "Owner", userId }] };
  await prisma.reportRun.create({ data: { ...run, periodKey: "DAILY:2026-12-04", periodFrom: "2026-12-04", status: "SENT" } });
  await prisma.reportRun.create({ data: { ...run, periodKey: "DAILY:2026-12-05", periodFrom: "2026-12-05", status: "PENDING" } });
  await prisma.reportExport.create({ data: { restaurantId, userId, userName: "Owner", report: "Sales", format: "pdf", rows: 3, periodFrom: "2026-12-01", periodTo: "2026-12-05" } });
  bytes = await readStoredBackup(restaurantId, (await createBackup(restaurantId, { kind: "manual", format: "zip", includeFiles: false })).id);
});
after(async () => { await removeAnalyticsWorlds(ids); await prisma.$disconnect(); });

test("another account gets the reports and goals, but no recipients and no sending", async () => {
  const other = await world("amoved");
  await restore(own(other), encrypt(bytes, PASSWORD), { mode: "migrate", confirmMigration: true, password: PASSWORD });
  assert.deepEqual(await count(other.restaurantId), everyOne);
  const schedule = await prisma.reportSchedule.findFirstOrThrow({ where: { restaurantId: other.restaurantId } });
  assert.deepEqual([schedule.active, schedule.recipientIds, schedule.nextRunAt], [false, [], null]);
  const runs = await prisma.reportRun.findMany({ where: { restaurantId: other.restaurantId }, orderBy: { periodKey: "asc" } });
  assert.deepEqual(runs.map((r) => [r.status, r.results]), [["SENT", []], ["SKIPPED", []]]);
  assert.deepEqual(await runDueReports(other.restaurantId), { queued: 0, sent: 0 });
  const settings = await prisma.analyticsSettings.findFirstOrThrow({ where: { restaurantId: other.restaurantId } });
  assert.equal(settingsSchema.parse(settings.settings).forecast.safetyPercent, 25);
  const alert = await prisma.businessAlert.findFirstOrThrow({ where: { restaurantId: other.restaurantId } });
  assert.deepEqual([alert.status, alert.note, (alert.history as unknown[]).length], ["RESOLVED", "Freezer", 1]);
  await restore(own(other), encrypt(bytes, PASSWORD), { mode: "migrate", confirmMigration: true, password: PASSWORD });
  assert.deepEqual(await count(other.restaurantId), everyOne, "a second restore adds nothing twice");
  assert.deepEqual(await count(w.restaurantId), everyOne, "the first restaurant keeps its own");
});

test("choosing only analytics brings back what was deleted", async () => {
  await prisma.businessTarget.deleteMany({ where: { restaurantId: w.restaurantId } });
  await prisma.savedReport.updateMany({ where: { restaurantId: w.restaurantId }, data: { name: "Sales" } });
  await restore(actor, bytes, { mode: "selective", modules: ["analytics"] });
  assert.deepEqual(await count(w.restaurantId), everyOne);
});

test("a complete restore over the same restaurant keeps its schedule and sends nothing old", async () => {
  await prisma.savedScenario.create({ data: { restaurantId: w.restaurantId, kind: "PRICE", name: "Later", input: {} } });
  await restore(actor, bytes, { mode: "complete", confirmReplace: true });
  assert.deepEqual(await count(w.restaurantId), everyOne);
  assert.equal(await prisma.reportRun.count({ where: { restaurantId: w.restaurantId, status: { in: ["PENDING", "RETRY", "RUNNING"] } } }), 0);
});

test("a backup from before this version still restores", async () => {
  const { manifest, data } = parseBackup(await readStoredBackup(w.restaurantId, (await createBackup(w.restaurantId, { kind: "manual", format: "zip", includeFiles: false })).id));
  const older = structuredClone(data), counts = { ...manifest.counts };
  for (const { model } of ENTITIES.filter((e) => e.module === "analytics")) { delete older[model]; delete counts[model]; }
  const target = await world("aolder");
  await restore(own(target), encrypt(buildZip({ ...manifest, counts }, older, new Map()), PASSWORD), { password: PASSWORD, mode: "migrate", confirmMigration: true });
  assert.ok(await prisma.menuCategory.count({ where: { restaurantId: target.restaurantId } }) > 0);
  assert.deepEqual(new Set(Object.values(await count(target.restaurantId))), new Set([0]));
});
