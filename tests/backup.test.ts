import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { buildJson, parseBackup, type Manifest } from "@/lib/backup/archive";
import { collectAssets, fetchImage } from "@/lib/backup/assets";
import { decrypt, encrypt } from "@/lib/backup/crypto";
import { fieldsOf } from "@/lib/backup/fields";
import { planRestore } from "@/lib/backup/plan";
import { ENTITIES, EXCLUDED_MODELS } from "@/lib/backup/registry";
import { isDue, nextRun, DEFAULT_SCHEDULE } from "@/lib/backup/schedule";
import { chunked, cloudinaryStorage, localStorage } from "@/lib/backup/storage";

process.env.BACKUP_ENCRYPTION_KEY = "unit-test-key";

test("every database model and column is backed up or deliberately excluded", () => {
  const models = Prisma.dmmf.datamodel.models;
  assert.deepEqual(
    [...ENTITIES.map((s) => s.model), ...EXCLUDED_MODELS].sort(),
    models.map((m) => m.name).sort()
  );

  const backedUp = models.filter((m) => !EXCLUDED_MODELS.includes(m.name as Prisma.ModelName));
  const excluded = backedUp.flatMap((model) => {
    const kept = new Set(fieldsOf(model.name as Prisma.ModelName).map((f) => f.name));
    return model.fields.filter((f) => f.kind !== "object" && !kept.has(f.name)).map((f) => `${model.name}.${f.name}`);
  });
  assert.deepEqual(excluded.sort(), [
    "Complaint.guestKey",
    "DiningSession.joinCode",
    "DiningSession.mergedIntoId",
    "DiningSession.openedById",
    "GuestParticipant.guestKey",
    "Ingredient.reserved",
    "MarketingMessage.leaseUntil",
    "MarketingSettings.checks",
    "MarketingSettings.simulation",
    "Order.guestKey",
    "PaymentShare.payerKey",
    "ReportRun.leaseUntil",
    "ReportRun.nextTryAt",
    "ReportRun.results",
    "Restaurant.isActive",
    "Restaurant.slug",
    "Restaurant.subscriptionStatus",
    "Restaurant.subscriptionTier",
    "ReviewScreening.attempts",
    "ReviewScreening.guestKey",
    "ReviewScreening.lockedUntil",
    "ServiceRequestDetail.guestKey",
    "Table.activeSessionId",
    "User.failedLoginCount",
    "User.lastLoginAt",
    "User.lockedUntil",
    "User.passwordHash",
    "User.pinHash",
    "User.recoveryCodeHashes",
    "User.sessionsRevokedAt",
    "User.totpEnabledAt",
    "User.totpSecret",
  ]);
});

test("every relation is remapped on restore", () => {
  for (const model of Prisma.dmmf.datamodel.models) {
    const spec = ENTITIES.find((s) => s.model === model.name);
    if (!spec) continue;
    for (const field of model.fields) {
      for (const column of field.relationFromFields ?? []) {
        if (column === "restaurantId" || spec.omit?.includes(column)) continue;
        assert.equal(spec.refs?.[column], field.type, `${model.name}.${column}`);
      }
    }
  }
});

test("parents are restored before their children", () => {
  const order = ENTITIES.map((s) => s.model);
  for (const spec of ENTITIES) {
    for (const target of Object.values(spec.refs ?? {})) {
      assert.ok(order.indexOf(target) < order.indexOf(spec.model), `${target} must precede ${spec.model}`);
    }
  }
});

test("password protection round-trips and rejects a wrong password or edit", () => {
  const sealed = encrypt(Buffer.from("secret data"), "correct horse");
  assert.equal(decrypt(sealed, "correct horse").toString(), "secret data");
  assert.throws(() => decrypt(sealed, "wrong horse"), /Wrong backup password/);
  sealed[sealed.length - 1] ^= 1;
  assert.throws(() => decrypt(sealed, "correct horse"), /damaged/);
});

const manifest: Manifest = {
  format: "tableos-backup",
  schemaVersion: 2,
  kind: "data",
  createdAt: "2026-01-01T00:00:00.000Z",
  restaurant: { id: "r1", name: "Cafe", slug: "cafe", currency: "PKR", timezone: "UTC" },
  counts: {},
  assets: [],
  missingAssets: [],
};

test("a JSON backup is signed, and an edit is detected", () => {
  const file = buildJson(manifest, { MenuItem: [{ id: "m1", basePrice: "10" }] });
  assert.equal(parseBackup(file).signed, true);
  assert.throws(() => parseBackup(Buffer.from(file.toString().replace('"10"', '"99"'))), /Integrity/);

  process.env.BACKUP_ENCRYPTION_KEY = "another-installation";
  assert.equal(parseBackup(file).signed, false);
  process.env.BACKUP_ENCRYPTION_KEY = "unit-test-key";
});

test("image downloads cannot reach internal addresses or other tenants' files", async () => {
  for (const url of ["http://example.com/a.png", "https://127.0.0.1/a.png", "https://169.254.169.254/meta", "https://localhost/a.png"]) {
    await assert.rejects(fetchImage(url, "r1"), url);
  }
  await assert.rejects(fetchImage("/uploads/r2/a.png", "r1"), /outside/);
  await assert.rejects(fetchImage("/uploads/r1/../r2/a.png", "r1"), /outside/);
});

test("unreadable images are reported, never dropped silently", async () => {
  const data = { MenuItem: [{ imageUrl: "/a.png" }, { imageUrl: "/b.png" }] };
  const result = await collectAssets(data, "r1", () => {}, async (url) => {
    if (url === "/b.png") throw new Error("404");
    return { bytes: Buffer.from("x"), mime: "image/png" };
  });
  assert.equal(result.assets.length, 1);
  assert.deepEqual(result.missing, [{ url: "/b.png", reason: "404" }]);
});

test("storage splits large files and keeps keys inside its root", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "store-"));
  const storage = chunked(localStorage(root), 4);
  await storage.put("history/r1/file", Buffer.from("0123456789"));
  assert.equal((await storage.get("history/r1/file"))!.toString(), "0123456789");
  assert.deepEqual(await storage.list("history/r1"), [{ key: "history/r1/file", size: 10 }]);
  await storage.delete("history/r1/file");
  assert.equal(await storage.get("history/r1/file"), null);
  await assert.rejects(localStorage(root).put("../escape", Buffer.from("x")));
  await rm(root, { recursive: true, force: true });
});

test("cloud storage uploads privately with a signed request", async (t) => {
  const calls: Array<{ url: string; body: unknown }> = [];
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: init?.body });
    return new Response("{}");
  });
  await cloudinaryStorage({ cloudName: "demo", apiKey: "key", apiSecret: "shh" }).put("history/r1/x", Buffer.from("x"));

  const form = calls[0].body as FormData;
  assert.equal(calls[0].url, "https://api.cloudinary.com/v1_1/demo/raw/upload");
  assert.equal(form.get("type"), "authenticated");
  assert.equal(form.get("public_id"), "tableos-backups/history/r1/x");
  assert.ok(form.get("signature"));
  assert.ok(![...form.values()].includes("shh"));
  // Cloudinary rejects raw uploads by the uploaded file name's extension.
  assert.doesNotMatch((form.get("file") as File).name, /\./);
});

test("a rejected upload reports the provider's reason", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { message: "resources with extension bin are not allowed" } }, { status: 400 })
  );
  const storage = cloudinaryStorage({ cloudName: "demo", apiKey: "key", apiSecret: "shh" });
  await assert.rejects(storage.put("history/r1/x", Buffer.from("x")), /extension bin are not allowed/);
});

test("schedules follow the restaurant timezone and run once per slot", () => {
  const schedule = { ...DEFAULT_SCHEDULE, enabled: true, time: "03:00", anchor: "2026-05-01T00:00:00Z" };
  const zone = "Asia/Karachi";
  const now = new Date("2026-05-10T12:00:00Z");
  assert.equal(nextRun(schedule, zone, now)!.toISOString(), "2026-05-10T22:00:00.000Z");
  assert.equal(isDue(schedule, zone, null, now), true);
  assert.equal(isDue(schedule, zone, new Date("2026-05-09T22:30:00Z"), now), false);
  assert.equal(isDue({ ...schedule, enabled: false }, zone, null, now), false);

  const weekly = { ...schedule, frequency: "weekly" as const, weekday: 1 };
  assert.equal(nextRun(weekly, "UTC", now)!.toISOString(), "2026-05-11T03:00:00.000Z");
  const monthly = { ...schedule, frequency: "monthly" as const, dayOfMonth: 5 };
  assert.equal(nextRun(monthly, "UTC", now)!.toISOString(), "2026-06-05T03:00:00.000Z");
});

test("a complete restore preview counts the records it will replace", () => {
  const station = { id: "s1", restaurantId: "r1", name: "Main", code: "MAIN" };
  const plan = planRestore({
    incoming: { KitchenStation: [station] },
    current: {},
    replaced: { KitchenStation: [station] },
    restaurantId: "r1",
    mode: "complete",
    modules: new Set(),
    foreign: false,
    confirmPaymentDestinations: false,
    keepContactDetails: false,
    occupied: { ids: {}, email: new Set(), qrCodeToken: new Set(), providerEventId: new Set(), receiptNumber: new Set(), riderCode: new Set(), cardToken: new Set() },
    resolveImage: (url) => url,
    now: new Date("2026-05-10T12:00:00Z"),
  });
  assert.equal(plan.summary.find((row) => row.model === "KitchenStation")!.existing, 1);
});
