import "./env";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { after, before, describe, test } from "node:test";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { buildZip, parseBackup, type BackupData } from "@/lib/backup/archive";
import { encrypt, sha256 } from "@/lib/backup/crypto";
import { readWorkspace } from "@/lib/backup/database";
import { derivedId } from "@/lib/backup/plan";
import { ENTITIES, type Row } from "@/lib/backup/registry";
import { prisma } from "@/lib/prisma";
import {
  createBackup,
  deleteBackup,
  downloadBackup,
  listBackups,
  readStoredBackup,
  runDueBackups,
  saveSchedule,
} from "@/services/backup.service";
import {
  listStaffAwaitingReinvite,
  previewRestore,
  reinviteStaff,
  restoreRequestSchema,
  runRestore,
  saveUploadPart,
  type Actor,
} from "@/services/restore.service";
import { createRichWorkspace, createWorkspace, OWNER_PASSWORD, removeWorkspace } from "./fixture";

const PASSWORD = "backup-pass-123";
const workspaces: string[] = [];
let uploads = 0;

const snapshot = (restaurantId: string) => readWorkspace(prisma, restaurantId);
const request = (input: object) => restoreRequestSchema.parse(input);
const total = (rows: Row[] | undefined, field: string) =>
  (rows ?? []).reduce((sum, row) => sum + Math.round(Number(row[field]) * 100), 0);
const counts = (data: BackupData) => Object.fromEntries(ENTITIES.map((s) => [s.model, data[s.model]?.length ?? 0]));

/** Leftovers of an interrupted run would clash with the names used here. */
async function clear(tag: string) {
  const old = await prisma.restaurant.findUnique({ where: { slug: `cafe-${tag}` } });
  if (old) await removeWorkspace(prisma, old.id);
}

async function rich(tag: string) {
  await clear(tag);
  const workspace = await createRichWorkspace(prisma, tag);
  workspaces.push(workspace.restaurant.id);
  return workspace;
}
async function empty(tag: string) {
  await clear(tag);
  const workspace = await createWorkspace(prisma, tag);
  workspaces.push(workspace.restaurant.id);
  return workspace;
}

async function upload(actor: Actor, bytes: Uint8Array) {
  const uploadId = (++uploads).toString(16).padStart(32, "0");
  for (let index = 0, offset = 0; offset < bytes.length; index++, offset += 1024 * 1024) {
    await saveUploadPart(actor.restaurantId, uploadId, index, bytes.subarray(offset, offset + 1024 * 1024));
  }
  return uploadId;
}

async function exportZip(restaurantId: string) {
  const backup = await createBackup(restaurantId, { kind: "manual", format: "zip", includeFiles: true });
  return { backup, bytes: await readStoredBackup(restaurantId, backup.id) };
}

/** Restores a password-protected copy of another workspace's backup. */
async function migrate(actor: Actor, bytes: Uint8Array, extra: object = {}) {
  const uploadId = await upload(actor, encrypt(bytes, PASSWORD));
  return runRestore(
    actor,
    request({ uploadId, password: PASSWORD, mode: "migrate", accountPassword: OWNER_PASSWORD, confirmMigration: true, ...extra })
  );
}

const imageHash = async (url: unknown) =>
  typeof url === "string" ? sha256(await fs.readFile(path.join(process.cwd(), "public", url))) : null;

/** Compares every model, after translating destination ids back to source ids. */
async function assertSameBusiness(source: BackupData, target: BackupData, targetId: string) {
  const reverse = new Map<string, string>();
  for (const spec of ENTITIES) {
    for (const row of source[spec.model] ?? []) {
      reverse.set(derivedId(targetId, spec.model, row.id as string), row.id as string);
    }
  }
  const back = (value: unknown) =>
    JSON.parse(JSON.stringify(value ?? null).replace(/r[a-f0-9]{24}/g, (id) => reverse.get(id) ?? id));
  // Values a restore must change on a shared installation, or deliberately leaves to the new owner.
  const changes: Record<string, string[]> = {
    Restaurant: ["id", "logoUrl", "coverImageUrl", "guestGuideImages", "bankIban", "bankAccountTitle", "easypaisaNumber", "jazzcashNumber", "whatsappAlertPhone", "createdAt"],
    User: ["restaurantId", "email", "isActive", "avatarUrl"],
    Table: ["restaurantId", "qrCodeToken"],
    Payment: ["restaurantId", "providerEventId"],
    DigitalReceipt: ["restaurantId", "receiptNumber"],
    Membership: ["restaurantId", "cardToken"],
    DeliveryRider: ["restaurantId", "riderCode", "photoUrl"],
    MenuItem: ["restaurantId", "imageUrl"],
    MenuCategory: ["restaurantId", "imageUrl"],
    ComboDeal: ["restaurantId", "imageUrl"],
  };

  for (const spec of ENTITIES) {
    // Fields a restore deliberately changes, such as closing an open till, are checked by their own tests.
    const deliberate = (source[spec.model] ?? []).flatMap((row) => Object.keys(spec.restoreAs?.(row) ?? {}));
    const ignore = [...(changes[spec.model] ?? ["restaurantId"]), ...deliberate];
    const tidy = (rows: Row[]) =>
      rows
        .filter((row) => !(spec.model === "User" && row.role !== "WAITER"))
        .map((row) => JSON.stringify(Object.fromEntries(Object.entries(row).filter(([k]) => !ignore.includes(k)).sort())))
        .sort();
    let expected = source[spec.model] ?? [];
    let actual = back(target[spec.model] ?? []) as Row[];
    if (spec.model === "KitchenStation") {
      // The destination already had its own MAIN station; it is matched, not duplicated.
      expected = expected.filter((row) => row.code !== "MAIN");
      actual = actual.filter((row) => row.code !== "MAIN");
    }
    if (spec.model === "StaffActivityLog") actual = actual.filter((row) => row.entityType !== "Backup");
    assert.deepEqual(tidy(actual), tidy(expected), `${spec.model} differs after restore`);
  }

  for (const [model, field] of [["MenuItem", "imageUrl"], ["MenuCategory", "imageUrl"], ["ComboDeal", "imageUrl"], ["Restaurant", "logoUrl"], ["DeliveryRider", "photoUrl"]] as const) {
    const hashes = async (data: BackupData) => (await Promise.all((data[model] ?? []).map((r) => imageHash(r[field])))).sort();
    assert.deepEqual(await hashes(target), await hashes(source), `${model}.${field} image bytes differ`);
  }
}

after(async () => {
  for (const id of workspaces) {
    await fs.rm(path.join(process.cwd(), "public", "uploads", id), { recursive: true, force: true });
  }
  await fs.rm(process.env.BACKUP_STORAGE_DIR!, { recursive: true, force: true });
  for (const id of workspaces) await removeWorkspace(prisma, id);
  await prisma.$disconnect();
});

describe("backup and restore", () => {
  let a: Awaited<ReturnType<typeof rich>>;
  let b: Awaited<ReturnType<typeof empty>>;
  let original: BackupData;
  let bytes: Buffer;

  before(async () => {
    a = await rich("source");
    b = await empty("target");
    original = await snapshot(a.restaurant.id);
    const exported = await exportZip(a.restaurant.id);
    assert.equal(exported.backup.status, "ok");
    bytes = exported.bytes;
  });

  test("the fixture and the export cover every model", () => {
    const document = parseBackup(bytes);
    assert.deepEqual(ENTITIES.map((spec) => spec.model).filter((model) => !document.data[model]?.length), [], "models missing from backup");
    assert.equal(document.manifest.assets.length, 8);
    assert.ok(document.signed);
  });

  test("the export holds no secrets or owner profile", () => {
    const text = Object.values(unzipSync(bytes)).map((b) => strFromU8(b)).join("");
    assert.doesNotMatch(text, /passwordHash|\$2[aby]\$/);
    assert.doesNotMatch(text, /owner-source@example\.test|Owner source/);
    assert.doesNotMatch(text, /secret-/, "sign-ins, codes, alerts and guest keys stay out of backups");
  });

  test("another account cannot restore without the backup password", async () => {
    const uploadId = await upload(b.actor, bytes);
    await assert.rejects(runRestore(b.actor, request({ uploadId, mode: "migrate", confirmMigration: true, accountPassword: OWNER_PASSWORD })), /password-protected/);
  });

  test("wrong backup password, wrong account password and non-owners are refused", async () => {
    const uploadId = await upload(b.actor, encrypt(bytes, PASSWORD));
    const base = { uploadId, mode: "migrate", confirmMigration: true };
    await assert.rejects(runRestore(b.actor, request({ ...base, password: "nope-nope", accountPassword: OWNER_PASSWORD })), /Wrong backup password/);
    await assert.rejects(runRestore(b.actor, request({ ...base, password: PASSWORD, accountPassword: "wrong" })), /account password/);
    await assert.rejects(runRestore({ ...b.actor, role: "MANAGER" }, request({ ...base, password: PASSWORD })), /owner/);
    await assert.rejects(runRestore(b.actor, request({ ...base, password: PASSWORD, confirmMigration: false })), /authorized/);
    assert.equal((await snapshot(b.restaurant.id)).MenuItem!.length, 0);
  });

  test("preview counts match what a restore does and write nothing", async () => {
    const uploadId = await upload(b.actor, encrypt(bytes, PASSWORD));
    const before = counts(await snapshot(b.restaurant.id));
    const preview = await previewRestore(b.actor, request({ uploadId, password: PASSWORD, mode: "migrate" }));
    assert.deepEqual(preview.errors, []);
    assert.equal(preview.integrity, "verified");
    assert.equal(preview.foreign, true);
    assert.equal(preview.summary.find((s) => s.model === "MenuItem")!.create, 2);
    assert.equal(preview.summary.find((s) => s.model === "KitchenStation")!.create, 1);
    assert.deepEqual(counts(await snapshot(b.restaurant.id)), before);
  });

  test("an interrupted restore changes nothing", async () => {
    const before = await snapshot(b.restaurant.id);
    const uploadId = await upload(b.actor, encrypt(bytes, PASSWORD));
    await assert.rejects(
      runRestore(
        b.actor,
        request({ uploadId, password: PASSWORD, mode: "migrate", accountPassword: OWNER_PASSWORD, confirmMigration: true }),
        (label) => {
          if (label === "Restoring Payment") throw new Error("connection lost");
        }
      ),
      /nothing was changed/
    );
    assert.deepEqual(await snapshot(b.restaurant.id), before);
    const leftovers = await fs.readdir(path.join(process.cwd(), "public", "uploads", b.restaurant.id)).catch(() => []);
    assert.deepEqual(leftovers, [], "uploaded images were not cleaned up");
  });

  test("Test A+B: full migration into another owner account", async () => {
    const ownerBefore = await prisma.user.findUniqueOrThrow({ where: { id: b.owner.id } });
    const result = await migrate(b.actor, bytes);
    const target = await snapshot(b.restaurant.id);

    await assertSameBusiness(original, target, b.restaurant.id);
    assert.ok(result.reprintQrCodes);
    assert.deepEqual(target.ServiceRecovery!.map((r) => r.status).sort(), ["CANCELLED", "COMPLETED"], "unfinished compensation is never carried out by a restore");
    assert.equal(target.PaymentRefund!.length, 1);
    assert.deepEqual(target.OrderStock!.map((r) => r.state), ["RELEASED"], "stock held by an old order is let go");
    assert.ok(target.CashSession!.every((r) => r.closedAt), "no till comes back open");
    const live = { where: { restaurantId: b.restaurant.id } };
    assert.deepEqual(await Promise.all([prisma.staffAlert.count(live), prisma.customerSession.count(live), prisma.contactVerification.count(live), prisma.customerRecognition.count(live)]), [0, 0, 0, 0]);
    assert.equal(total(target.Order, "totalAmount"), total(original.Order, "totalAmount"));
    assert.equal(total(target.Payment, "totalPaid"), total(original.Payment, "totalPaid"));
    assert.equal(target.Customer![0].loyaltyPoints, 120);

    const ownerAfter = await prisma.user.findUniqueOrThrow({ where: { id: b.owner.id } });
    assert.deepEqual(ownerAfter, ownerBefore, "destination owner changed");
    const restaurant = await prisma.restaurant.findUniqueOrThrow({ where: { id: b.restaurant.id } });
    assert.equal(restaurant.slug, "cafe-target");
    assert.equal(restaurant.bankIban, null, "bank details need confirmation");

    const members = await prisma.user.findMany({ where: { restaurantId: b.restaurant.id, NOT: { id: b.owner.id } } });
    assert.ok(members.length === 2 && members.every((m) => !m.isActive && m.passwordHash === "restore-locked"));
    assert.ok(members.every((m) => m.email.endsWith("@restored.invalid")));
    assert.equal(await prisma.user.count({ where: { restaurantId: b.restaurant.id, role: "OWNER" } }), 1);

    assert.deepEqual(await snapshot(a.restaurant.id), original, "source workspace changed");
    const foreignIds = new Set(ENTITIES.flatMap((s) => (original[s.model] ?? []).map((r) => r.id)));
    assert.ok(ENTITIES.every((s) => (target[s.model] ?? []).every((r) => !foreignIds.has(r.id))));
  });

  test("Test C: restoring again creates no duplicates", async () => {
    const before = await snapshot(b.restaurant.id);
    for (let run = 0; run < 2; run++) {
      const result = await migrate(b.actor, bytes);
      assert.equal(result.summary.reduce((n, s) => n + s.create + s.update, 0), 0, JSON.stringify(result.summary.filter((s) => s.create + s.update)));
    }
    const after = await snapshot(b.restaurant.id);
    for (const spec of ENTITIES) {
      if (spec.model === "StaffActivityLog") continue;
      assert.deepEqual(after[spec.model], before[spec.model], `${spec.model} changed on repeat restore`);
    }
  });

  test("bank details apply only after confirmation", async () => {
    await migrate(b.actor, bytes, { confirmPaymentDestinations: true });
    const restaurant = await prisma.restaurant.findUniqueOrThrow({ where: { id: b.restaurant.id } });
    assert.equal(restaurant.bankIban, "PK00TEST0000000001");
  });

  test("restored staff sign in only after a reinvite", async () => {
    const [member] = await listStaffAwaitingReinvite(b.restaurant.id);
    await assert.rejects(reinviteStaff(b.actor, { userId: member.id, email: a.owner.email, password: "password-1" }), /already exists/);
    await reinviteStaff(b.actor, { userId: member.id, email: "new-hire@example.test", password: "password-1" });
    const updated = await prisma.user.findUniqueOrThrow({ where: { id: member.id } });
    assert.ok(updated.isActive && updated.passwordHash.startsWith("$2"));
  });

  test("merge keeps newer records and restores missing ones", async () => {
    await prisma.menuItem.update({ where: { id: a.dish.id }, data: { basePrice: "1111" } });
    await prisma.review.deleteMany({ where: { restaurantId: a.restaurant.id } });
    const uploadId = await upload(a.actor, bytes);
    const preview = await previewRestore(a.actor, request({ uploadId }));
    assert.equal(preview.summary.find((s) => s.model === "MenuItem")!.conflicts, 1);
    assert.equal(preview.summary.find((s) => s.model === "Review")!.create, 1);
    await runRestore(a.actor, request({ uploadId }));
    const dish = await prisma.menuItem.findUniqueOrThrow({ where: { id: a.dish.id } });
    assert.equal(dish.basePrice.toString(), "1111");
    assert.equal(await prisma.review.count({ where: { restaurantId: a.restaurant.id } }), 1);
  });

  test("Test D: selective restore of dishes and images touches nothing else", async () => {
    await prisma.menuItem.deleteMany({ where: { restaurantId: a.restaurant.id } });
    await prisma.customer.update({ where: { id: a.customer.id }, data: { loyaltyPoints: 999 } });
    await prisma.table.update({ where: { id: a.table.id }, data: { capacity: 2 } });
    const before = await snapshot(a.restaurant.id);
    const uploadId = await upload(a.actor, bytes);
    await runRestore(a.actor, request({ uploadId, mode: "selective", modules: ["dishes", "images"] }));
    const after = await snapshot(a.restaurant.id);

    assert.equal(after.MenuItem!.length, 2);
    assert.equal(await imageHash(after.MenuItem!.find((i) => i.id === a.dish.id)!.imageUrl), await imageHash(original.MenuItem!.find((i) => i.id === a.dish.id)!.imageUrl));
    for (const spec of ENTITIES) {
      if (["MenuItem", "StaffActivityLog"].includes(spec.model)) continue;
      assert.deepEqual(after[spec.model], before[spec.model], `${spec.model} changed`);
    }
  });

  test("selective restore pulls in only the parents it needs", async () => {
    const c = await empty("selective");
    const uploadId = await upload(c.actor, encrypt(bytes, PASSWORD));
    const base = { uploadId, password: PASSWORD, mode: "selective", modules: ["dishes"] };
    const preview = await previewRestore(c.actor, request(base));
    assert.deepEqual(preview.requiredModules.sort(), ["categories", "stations"]);
    await runRestore(c.actor, request({ ...base, accountPassword: OWNER_PASSWORD, confirmMigration: true }));
    const after = await snapshot(c.restaurant.id);
    assert.equal(after.MenuItem!.length, 2);
    assert.equal(after.MenuItemVariant!.length, 0);
    assert.equal(after.Customer!.length, 0);
    assert.ok(after.MenuItem!.every((dish) => dish.imageUrl === null), "images were not selected");
  });

  test("complete restore rolls back on failure and succeeds from a safety backup", async () => {
    const extra = await prisma.customer.create({ data: { restaurantId: a.restaurant.id, name: "Later" } });
    const before = await snapshot(a.restaurant.id);
    const uploadId = await upload(a.actor, bytes);
    const input = request({ uploadId, mode: "complete", confirmReplace: true, accountPassword: OWNER_PASSWORD });
    await assert.rejects(
      runRestore(a.actor, input, (label) => {
        if (label === "Verifying restored data") throw new Error("database went away");
      }),
      /nothing was changed/
    );
    assert.deepEqual(await snapshot(a.restaurant.id), before);

    await assert.rejects(runRestore(a.actor, request({ uploadId, mode: "complete", accountPassword: OWNER_PASSWORD })), /replaced/);
    const result = await runRestore(a.actor, input);
    assert.ok(result.safetyBackupId);
    assert.ok(parseBackup(await readStoredBackup(a.restaurant.id, result.safetyBackupId)).data.Customer!.some((r) => r.id === extra.id));
    const after = await snapshot(a.restaurant.id);
    assert.equal(await prisma.customer.findUnique({ where: { id: extra.id } }), null);
    assert.equal(after.Customer![0].loyaltyPoints, 120);
    assert.equal(after.User!.length, original.User!.length);
    for (const spec of ENTITIES) {
      if (["User", "StaffActivityLog", "Restaurant"].includes(spec.model)) continue;
      assert.equal(after[spec.model]!.length, original[spec.model]!.length, `${spec.model} count`);
    }
    assert.equal(total(after.Payment, "totalPaid"), total(original.Payment, "totalPaid"));
  });

  test("an order that arrives while a restore is prepared stops it, and nothing changes", async () => {
    const uploadId = await upload(a.actor, bytes);
    let order: Promise<{ id: string }> | undefined;
    await assert.rejects(
      runRestore(a.actor, request({ uploadId, mode: "complete", confirmReplace: true, accountPassword: OWNER_PASSWORD }), (label) => {
        if (label === "Mapping relationships") order ??= prisma.order.create({ data: { restaurantId: a.restaurant.id, orderNumber: "LATE-1", subtotal: 100, totalAmount: 100 } }).then((o) => o);
      }),
      /New orders arrived/
    );
    const { id } = await order!;
    assert.ok(await prisma.order.findUnique({ where: { id } }), "the new order is still there");
    await prisma.order.delete({ where: { id } });
  });

  test("disaster recovery keeps original ids once the source is gone", async () => {
    const source = await rich("lost");
    const lost = await snapshot(source.restaurant.id);
    const { bytes: copy } = await exportZip(source.restaurant.id);
    await removeWorkspace(prisma, source.restaurant.id);
    await fs.rm(path.join(process.cwd(), "public", "uploads", source.restaurant.id), { recursive: true, force: true });

    const fresh = await empty("recovered");
    await migrate(fresh.actor, copy);
    const recovered = await snapshot(fresh.restaurant.id);
    assert.ok(lost.Order!.every((o) => recovered.Order!.some((r) => r.id === o.id && r.orderNumber === o.orderNumber)));
    assert.equal(recovered.DigitalReceipt![0].receiptNumber, "RCP-lost");
    assert.equal(recovered.Table!.find((t) => t.number === "T-1")!.qrCodeToken, lost.Table!.find((t) => t.number === "T-1")!.qrCodeToken);
    assert.ok(recovered.User!.some((u) => u.email === "sara-lost@example.test" && u.isActive === false));
  });
});

describe("damaged and hostile files", () => {
  let c: Awaited<ReturnType<typeof rich>>;
  let bytes: Buffer;

  before(async () => {
    c = await rich("damaged");
    bytes = (await exportZip(c.restaurant.id)).bytes;
  });

  const rejects = async (file: Uint8Array, pattern: RegExp) => {
    const uploadId = await upload(c.actor, file);
    await assert.rejects(previewRestore(c.actor, request({ uploadId })), pattern);
  };

  test("truncated, tampered and future-version archives are rejected", async () => {
    await rejects(bytes.subarray(0, bytes.length - 200), /corrupted|missing/);

    const entries = unzipSync(bytes);
    const name = "Digital-Restaurant-Backup/database.json";
    await rejects(zipSync({ ...entries, [name]: strToU8(strFromU8(entries[name]).replace("980.5", "1.0")) }), /Integrity/);

    const document = parseBackup(bytes);
    await rejects(buildZip({ ...document.manifest, schemaVersion: 99 }, document.data, document.files), /version 99/);
    await rejects(zipSync({ ...entries, "Digital-Restaurant-Backup/../evil.sh": strToU8("x") }), /Unexpected file/);
  });

  test("a missing dependency blocks the restore", async () => {
    const document = parseBackup(bytes);
    const data = { ...document.data, MenuCategory: [] };
    const manifest = { ...document.manifest, counts: { ...document.manifest.counts, MenuCategory: 0 } };
    const uploadId = await upload(c.actor, buildZip(manifest, data, document.files));
    const preview = await previewRestore(c.actor, request({ uploadId }));
    assert.match(preview.errors.join(), /missing MenuCategory/);
    await assert.rejects(runRestore(c.actor, request({ uploadId })), /failed validation/);
  });

  test("a row cannot smuggle a reference into another tenant", async () => {
    const victim = await rich("victim");
    const document = parseBackup(bytes);
    const reviews = document.data.Review!.map((r) => ({ ...r, id: "injected", createdAt: "2026-01-01T00:00:00.000Z", tableId: victim.table.id, restaurantId: victim.restaurant.id }));
    const uploadId = await upload(c.actor, buildZip({ ...document.manifest, counts: { ...document.manifest.counts, ReviewScreening: 0 } }, { ...document.data, Review: reviews, ReviewScreening: [] }, document.files));
    await runRestore(c.actor, request({ uploadId }));
    const injected = await prisma.review.findUniqueOrThrow({ where: { id: "injected" } });
    assert.equal(injected.restaurantId, c.restaurant.id);
    assert.equal(injected.tableId, null);
  });

  test("a missing image marks the backup incomplete", async () => {
    await fs.rm(path.join(process.cwd(), "public", "uploads", c.restaurant.id, "truffle.png"));
    const backup = await createBackup(c.restaurant.id, { kind: "manual", format: "zip", includeFiles: true });
    assert.equal(backup.status, "partial");
    assert.equal(backup.missingAssets.length, 1);
  });

  test("a version 1.0 file restores only into its own workspace", async () => {
    const legacy = Buffer.from(JSON.stringify({
      version: "1.0",
      data: {
        restaurant: { id: c.restaurant.id, name: "Old Name" },
        tables: [{ id: "legacy-table", number: "T-9", capacity: 4, zone: "Main Hall", posX: 0, posY: 0, rotation: 0, shape: "ROUND", isPlaced: true, status: "AVAILABLE", isActive: true, qrCodeToken: "legacy-token", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }],
      },
    }));
    const uploadId = await upload(c.actor, legacy);
    await runRestore(c.actor, request({ uploadId }));
    assert.equal(await prisma.table.count({ where: { restaurantId: c.restaurant.id, number: "T-9" } }), 1);
    const other = await empty("legacy-other");
    const otherUpload = await upload(other.actor, legacy);
    await assert.rejects(runRestore(other.actor, request({ uploadId: otherUpload })), /1\.0/);
  });

  test("the data-only JSON export restores records", async () => {
    const backup = await createBackup(c.restaurant.id, { kind: "manual", format: "json", includeFiles: false });
    await prisma.review.deleteMany({ where: { restaurantId: c.restaurant.id } });
    await runRestore(c.actor, request({ backupId: backup.id }));
    assert.ok((await prisma.review.count({ where: { restaurantId: c.restaurant.id } })) > 0);
  });
});

describe("a database that has not received the newest tables", () => {
  const undo = new Error("undo");
  /** Hides the tables for one transaction that is always rolled back. */
  const without = (tables: string[], work: (tx: Prisma.TransactionClient) => Promise<void>) =>
    prisma.$transaction(async (tx) => {
      for (const table of tables) await tx.$executeRawUnsafe(`ALTER TABLE "${table}" RENAME TO "${table}_hidden"`);
      await work(tx);
      throw undo;
    }, { timeout: 60_000 }).catch((error) => { if (error !== undo) throw error; });

  test("a backup still saves everything that exists", async () => {
    const workspace = await rich("oldtables");
    const full = await snapshot(workspace.restaurant.id);
    await without(["ServiceRecovery", "ComplaintCategory"], async (tx) => {
      const saved = await readWorkspace(tx, workspace.restaurant.id);
      assert.equal(saved.ServiceRecovery, undefined);
      assert.equal(saved.ComplaintCategory, undefined);
      assert.equal(saved.Order!.length, full.Order!.length);
      assert.equal(saved.Payment!.length, full.Payment!.length);
      assert.equal(saved.Complaint!.length, 1);
    });
    assert.equal((await snapshot(workspace.restaurant.id)).ServiceRecovery!.length, 2);
  });
});

describe("history and schedules", () => {
  test("history, protected download, isolation, delete, schedule and retention", async () => {
    const d = await rich("history");
    const other = await empty("history-other");
    const backup = await createBackup(d.restaurant.id, { kind: "manual", format: "zip", includeFiles: true });

    const file = await downloadBackup(d.restaurant.id, d.owner.id, backup.id, PASSWORD);
    assert.match(file.fileName, /^Cafe-history_Full_Backup_\d{4}-\d\d-\d\d_\d\d-\d\d\.zip\.enc$/);
    await assert.rejects(readStoredBackup(other.restaurant.id, backup.id), /not found/);
    await deleteBackup(d.restaurant.id, d.owner.id, backup.id);
    assert.equal((await listBackups(d.restaurant.id)).length, 0);

    const saved = new Date("2026-05-01T00:00:00Z");
    await saveSchedule(d.restaurant.id, d.owner.id, { enabled: true, frequency: "daily", time: "03:00", weekday: 1, dayOfMonth: 1, everyDays: 3, format: "zip", includeFiles: true, retention: 2 }, saved);
    for (let day = 2; day <= 5; day++) await runDueBackups(new Date(`2026-05-0${day}T12:00:00Z`));
    const automatic = (await listBackups(d.restaurant.id)).filter((e) => e.kind === "automatic");
    assert.equal(automatic.length, 2);
    const repeat = await runDueBackups(new Date("2026-05-05T13:00:00Z"));
    assert.equal(repeat.find((r) => r.restaurantId === d.restaurant.id)!.status, "skipped");
  });
});
