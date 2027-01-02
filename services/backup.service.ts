import "server-only";
import { eachRestaurant } from "@/lib/each-restaurant";
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { recordStaffActivitySafe } from "@/lib/activity";
import { buildJson, buildZip, parseBackup, SCHEMA_VERSION, type BackupData, type Manifest } from "@/lib/backup/archive";
import { collectAssets, imageReferences, type CollectedAssets } from "@/lib/backup/assets";
import { decrypt, encrypt, serverSecret } from "@/lib/backup/crypto";
import { delegate, readWorkspace, type Progress } from "@/lib/backup/database";
import { ENTITIES, type ModelName } from "@/lib/backup/registry";
import { DEFAULT_SCHEDULE, isDue, nextRun, scheduleSchema, type Schedule } from "@/lib/backup/schedule";
import { backupStorageKind, getBackupStorage } from "@/lib/backup/storage";
import { AppError, NotFoundError } from "@/lib/errors";
import { placeLabel } from "@/lib/order-place";
import { prisma } from "@/lib/prisma";
import { getZonedParts, safeTimeZone } from "@/lib/timezone";
import { ownsOrganizationOf } from "@/services/organization/access.service";

export type BackupKind = "manual" | "automatic" | "safety";
export type BackupFormat = "zip" | "json";
export type BackupStatus = "ok" | "partial" | "failed";

export interface BackupEntry {
  id: string;
  createdAt: string;
  kind: BackupKind;
  format: BackupFormat;
  status: BackupStatus;
  size: number;
}

const ENTRY = /^(\d{14})-([a-f0-9]{8})__(manual|automatic|safety)__(zip|json)__(ok|partial|failed)$/;
const SAFETY_COPIES = 5;

const historyPrefix = (restaurantId: string) => `history/${restaurantId}`;
const scheduleKey = (restaurantId: string) => `schedules/${restaurantId}`;

function toEntry(key: string, size: number): BackupEntry | null {
  const name = key.slice(key.lastIndexOf("/") + 1);
  const match = ENTRY.exec(name);
  if (!match) return null;
  const [, stamp, , kind, format, status] = match;
  const iso = stamp.replace(/(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/, "$1-$2-$3T$4:$5:$6Z");
  return { id: name, createdAt: iso, kind, format, status, size } as BackupEntry;
}

function newEntryId(kind: BackupKind, format: BackupFormat, status: BackupStatus, now: Date) {
  const stamp = now.toISOString().replace(/\D/g, "").slice(0, 14);
  return `${stamp}-${randomBytes(4).toString("hex")}__${kind}__${format}__${status}`;
}

export async function listBackups(restaurantId: string): Promise<BackupEntry[]> {
  const objects = await getBackupStorage().list(historyPrefix(restaurantId));
  return objects
    .flatMap(({ key, size }) => toEntry(key, size) ?? [])
    .sort((a, b) => b.id.localeCompare(a.id));
}

/** An owner of this restaurant, or of every branch of its organization. Branches opened by head office have no owner of their own. */
export async function mayBackUp(userId: string, restaurantId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isActive: true, role: true, restaurantId: true } });
  if (!user?.isActive) return false;
  return (user.role === "OWNER" && user.restaurantId === restaurantId) || ownsOrganizationOf(userId, restaurantId);
}

function assertEntryId(id: string) {
  if (!ENTRY.test(id)) throw new NotFoundError("Backup not found.");
}

/** Decrypted archive bytes of a stored backup belonging to this restaurant. */
export async function readStoredBackup(restaurantId: string, id: string) {
  assertEntryId(id);
  const stored = await getBackupStorage().get(`${historyPrefix(restaurantId)}/${id}`);
  if (!stored) throw new NotFoundError("Backup not found.");
  return decrypt(stored, serverSecret());
}

export async function deleteBackup(restaurantId: string, userId: string, id: string) {
  assertEntryId(id);
  await getBackupStorage().delete(`${historyPrefix(restaurantId)}/${id}`);
  await audit(restaurantId, userId, "Deleted a backup", { backupId: id });
}

export async function audit(restaurantId: string, userId: string, action: string, metadata?: Prisma.InputJsonValue) {
  await recordStaffActivitySafe(prisma, {
    restaurantId,
    userId,
    action,
    entityType: "Backup",
    metadata,
  });
}

const two = (value: number) => String(value).padStart(2, "0");

export function backupFileName(
  restaurantName: string,
  timeZone: string,
  at: Date,
  format: BackupFormat,
  encrypted: boolean
) {
  const name = restaurantName.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "Restaurant";
  const p = getZonedParts(at, safeTimeZone(timeZone));
  const stamp = `${p.year}-${two(p.month)}-${two(p.day)}_${two(p.hour)}-${two(p.minute)}`;
  const label = format === "zip" ? "Full_Backup" : "Data_Backup";
  return `${name}_${label}_${stamp}.${format}${encrypted ? ".enc" : ""}`;
}

export async function downloadBackup(restaurantId: string, userId: string, id: string, password?: string) {
  const bytes = await readStoredBackup(restaurantId, id);
  const entry = toEntry(id, 0)!;
  const restaurant = await prisma.restaurant.findUniqueOrThrow({
    where: { id: restaurantId },
    select: { name: true, timezone: true },
  });
  await audit(restaurantId, userId, "Downloaded a backup", { backupId: id, protected: Boolean(password) });
  return {
    fileName: backupFileName(restaurant.name, restaurant.timezone, new Date(entry.createdAt), entry.format, Boolean(password)),
    bytes: password ? encrypt(bytes, password) : bytes,
  };
}

/** Owner accounts keep their personal profile; only a reference for past records travels. */
function withoutOwnerProfiles(data: BackupData): BackupData {
  return {
    ...data,
    User: data.User?.map((user) =>
      user.role === "OWNER" || user.role === "SUPER_ADMIN"
        ? { ...user, name: "Previous owner", email: "", phone: null, avatarUrl: null }
        : user
    ),
  };
}

const countsOf = (data: BackupData) =>
  Object.fromEntries(Object.entries(data).map(([model, rows]) => [model, rows.length]));

export interface CreateBackupOptions {
  kind: BackupKind;
  format: BackupFormat;
  includeFiles: boolean;
  userId?: string;
  onProgress?: Progress;
  now?: Date;
}

/** Builds, verifies and stores one backup. */
export async function createBackup(restaurantId: string, options: CreateBackupOptions) {
  const { kind, format, userId, onProgress = () => {} } = options;
  const storage = getBackupStorage();
  const secret = serverSecret();

  onProgress("Preparing backup", 0, 1);
  const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
  if (!restaurant) throw new NotFoundError("Restaurant workspace not found.");

  // One repeatable-read snapshot: orders taken meanwhile cannot half-appear.
  const data = withoutOwnerProfiles(
    await prisma.$transaction(
      (tx) => readWorkspace(tx, restaurantId, (model, done, total) => onProgress(`Exporting ${model}`, done, total)),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000, maxWait: 15_000 }
    )
  );

  const includeFiles = format === "zip" && options.includeFiles;
  const collected: CollectedAssets = includeFiles
    ? await collectAssets(data, restaurantId, (done, total) => onProgress("Collecting images", done, total))
    : { assets: [], missing: [], files: new Map() };

  const now = options.now ?? new Date();
  const manifest: Manifest = {
    format: "tableos-backup",
    schemaVersion: SCHEMA_VERSION,
    kind: includeFiles ? "full" : "data",
    createdAt: now.toISOString(),
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      slug: restaurant.slug,
      currency: restaurant.currency,
      timezone: restaurant.timezone,
    },
    counts: countsOf(data),
    assets: collected.assets,
    missingAssets: collected.missing,
  };

  onProgress("Generating archive", 0, 1);
  const archive = format === "zip" ? buildZip(manifest, data, collected.files) : buildJson(manifest, data);

  onProgress("Verifying integrity", 0, 1);
  parseBackup(archive);

  onProgress("Saving to private storage", 0, 1);
  const status: BackupStatus = collected.missing.length ? "partial" : "ok";
  const id = newEntryId(kind, format, status, now);
  await storage.put(`${historyPrefix(restaurantId)}/${id}`, encrypt(archive, secret));

  if (userId) {
    await audit(restaurantId, userId, `Created a ${kind} backup`, {
      backupId: id,
      missingFiles: collected.missing.length,
    });
  }
  onProgress("Backup completed", 1, 1);
  return {
    id,
    status,
    records: Object.values(manifest.counts).reduce((sum, n) => sum + (n ?? 0), 0),
    files: collected.assets.length,
    missingAssets: collected.missing,
  };
}

/** Keeps the newest `keep` usable backups of one kind, plus nothing older than them. */
async function prune(restaurantId: string, kind: BackupKind, keep: number) {
  const entries = (await listBackups(restaurantId)).filter((e) => e.kind === kind);
  const usable = entries.filter((e) => e.status !== "failed");
  const oldestKept = usable[keep - 1]?.id;
  if (!oldestKept) return;
  const storage = getBackupStorage();
  for (const entry of entries.filter((e) => e.id < oldestKept)) {
    await storage.delete(`${historyPrefix(restaurantId)}/${entry.id}`);
  }
}

export async function createSafetyBackup(restaurantId: string, onProgress?: Progress) {
  const result = await createBackup(restaurantId, { kind: "safety", format: "zip", includeFiles: true, onProgress });
  // Read it back from storage before anything is replaced.
  parseBackup(await readStoredBackup(restaurantId, result.id));
  await prune(restaurantId, "safety", SAFETY_COPIES);
  return result;
}

export async function getSchedule(restaurantId: string): Promise<Schedule> {
  const stored = await getBackupStorage().get(scheduleKey(restaurantId));
  if (!stored) return DEFAULT_SCHEDULE;
  return scheduleSchema.parse(JSON.parse(decrypt(stored, serverSecret()).toString("utf8")));
}

export async function saveSchedule(restaurantId: string, userId: string, input: unknown, now = new Date()) {
  const schedule: Schedule = { ...scheduleSchema.parse(input), anchor: now.toISOString() };
  await getBackupStorage().put(scheduleKey(restaurantId), encrypt(Buffer.from(JSON.stringify(schedule)), serverSecret()));
  await audit(restaurantId, userId, "Updated the automatic backup schedule", { enabled: schedule.enabled });
  return schedule;
}

/** Cron entry point: backs up every restaurant whose schedule is due. */
export async function runDueBackups(now = new Date()) {
  const results: Array<{ restaurantId: string; status: BackupStatus | "skipped" }> = [];

  await eachRestaurant("BACKUP_JOB", async ({ id, timezone }) => {
    let schedule: Schedule | null = null;
    try {
      schedule = await getSchedule(id);
      if (!schedule.enabled) return;
      const last = (await listBackups(id)).find((e) => e.kind === "automatic" && e.status !== "failed");
      if (!isDue(schedule, timezone, last ? new Date(last.createdAt) : null, now)) {
        results.push({ restaurantId: id, status: "skipped" });
        return;
      }
      const backup = await createBackup(id, {
        kind: "automatic",
        format: schedule.format,
        includeFiles: schedule.includeFiles,
        now,
      });
      await prune(id, "automatic", schedule.retention);
      results.push({ restaurantId: id, status: backup.status });
    } catch (error) {
      console.error("[SCHEDULED_BACKUP_FAILED]", id, error);
      if (schedule?.enabled) {
        const reason = error instanceof Error ? error.message : "Unknown error";
        await getBackupStorage()
          .put(
            `${historyPrefix(id)}/${newEntryId("automatic", schedule.format, "failed", now)}`,
            encrypt(Buffer.from(reason), serverSecret())
          )
          .catch(() => {});
      }
      results.push({ restaurantId: id, status: "failed" });
    }
  }, { budgetMs: 200_000 });
  return results;
}

const GROUPS: Array<{ title: string; items: Array<[label: string, model: ModelName, where?: object]> }> = [
  {
    title: "Restaurant & Configuration",
    items: [
      ["Restaurant settings", "Restaurant"],
      ["Kitchen stations", "KitchenStation"],
      ["Tables & QR codes", "Table"],
      ["Custom roles", "CustomRole"],
      ["Delivery settings", "DeliverySettings"],
    ],
  },
  {
    title: "Menu",
    items: [
      ["Categories", "MenuCategory"],
      ["Dishes", "MenuItem"],
      ["Variants", "MenuItemVariant"],
      ["Add-ons", "MenuItemModifier"],
      ["Combos", "ComboDeal"],
    ],
  },
  {
    title: "Sales & Payments",
    items: [
      ["Orders", "Order"],
      ["Order items", "OrderItem"],
      ["Payments", "Payment"],
      ["Refunds", "Payment", { status: "REFUNDED" }],
      ["Receipts", "DigitalReceipt"],
    ],
  },
  {
    title: "Customers & Guests",
    items: [
      ["Customers", "Customer"],
      ["Loyalty entries", "LoyaltyTransaction"],
      ["Reviews", "Review"],
      ["Reservations", "TableBooking", { type: "RESERVATION" }],
      ["Waitlist", "TableBooking", { type: "WAITLIST" }],
    ],
  },
  {
    title: "Staff & Operations",
    items: [
      ["Staff members", "User"],
      ["Attendance records", "StaffShift"],
      ["Service requests", "ServiceRequest"],
      ["Deliveries", "Delivery"],
      ["Riders", "DeliveryRider"],
      ["Activity logs", "StaffActivityLog"],
    ],
  },
];

export async function getBackupOverview(restaurantId: string) {
  const restaurant = await prisma.restaurant.findUniqueOrThrow({
    where: { id: restaurantId },
    select: { timezone: true },
  });
  const count = (model: ModelName, where: object = {}) => {
    const spec = ENTITIES.find((s) => s.model === model)!;
    return delegate(prisma, model).count({ where: { AND: [spec.scope(restaurantId), where] } });
  };

  const [groups, totals, imageRows, lastRestore] = await Promise.all([
    Promise.all(
      GROUPS.map(async (group) => ({
        title: group.title,
        items: await Promise.all(
          group.items.map(async ([label, model, where]) => ({ label, count: await count(model, where) }))
        ),
      }))
    ),
    Promise.all(ENTITIES.map((spec) => count(spec.model))),
    Promise.all(
      ENTITIES.filter((spec) => spec.imageFields).map(async (spec) => {
        const fields = [...spec.imageFields!, ...(spec.model === "Restaurant" ? ["guestGuideImages"] : [])];
        const rows = await delegate(prisma, spec.model).findMany({
          where: spec.scope(restaurantId),
          select: Object.fromEntries(fields.map((f) => [f, true])),
        });
        return [spec.model, rows] as const;
      })
    ),
    prisma.staffActivityLog.findFirst({
      where: { restaurantId, entityType: "Backup", action: { startsWith: "Restored" } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);

  const records = totals.reduce((sum, n) => sum + n, 0);
  const images = imageReferences(Object.fromEntries(imageRows)).size;
  const storageKind = backupStorageKind();
  const [history, schedule] = storageKind
    ? await Promise.all([listBackups(restaurantId), getSchedule(restaurantId)])
    : [[] as BackupEntry[], DEFAULT_SCHEDULE];
  const lastGood = history.find((e) => e.status !== "failed" && e.kind !== "safety");
  const lastFull = history.find((e) => e.status !== "failed" && e.format === "zip");

  return {
    groups,
    storage: {
      kind: storageKind,
      records,
      images,
      storedBackups: history.length,
      // Measured from the newest full backup; otherwise a rough per-record and per-image guess.
      estimatedBytes: lastFull?.size ?? records * 300 + images * 250_000,
      lastBackup: lastGood?.createdAt ?? null,
      lastFailure: history[0]?.status === "failed" ? history[0].createdAt : null,
      lastRestore: lastRestore?.createdAt.toISOString() ?? null,
      nextBackup: nextRun(schedule, restaurant.timezone)?.toISOString() ?? null,
    },
    schedule,
  };
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? "");
  // Spreadsheet apps run cells that start like a formula.
  if (/^[=+\-@\t\r]/.test(str) && Number.isNaN(Number(str))) str = `'${str}`;
  return /[",\r\n]/.test(str) ? `"${str.replaceAll('"', '""')}"` : str;
}

const EXPORT_PART = 2000;

/** CSV of all orders and their successful payments, for accounting. */
export async function exportOrdersCsv(restaurantId: string) {
  if (!restaurantId) throw new AppError("No restaurant selected.", 400);
  const restaurant = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { name: true } });
  // Read in parts: years of orders do not fit in one answer from the database.
  const readPart = (after?: string) => prisma.order.findMany({
    where: { restaurantId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: EXPORT_PART,
    ...(after ? { cursor: { id: after }, skip: 1 } : {}),
    include: { table: { select: { number: true } }, payments: { where: { status: "SUCCEEDED" }, select: { amount: true, method: true } } },
  });

  const headers = [
    "OrderNumber", "Date", "Table", "GuestName", "GuestEmail", "Status", "Subtotal",
    "Discount", "Tax", "ServiceCharge", "Tip", "TotalAmount", "PaidAmount", "PaymentMethods",
  ];
  const rowOf = (order: Awaited<ReturnType<typeof readPart>>[number]) => {
    const paid = order.payments.reduce((sum, p) => sum.plus(p.amount), new Prisma.Decimal(0));
    return [
      order.orderNumber,
      order.createdAt.toISOString(),
      placeLabel(order.orderType, order.table?.number),
      order.guestName,
      order.guestEmail,
      order.status,
      order.subtotal.toFixed(2),
      order.discountAmount.toFixed(2),
      order.taxAmount.toFixed(2),
      order.serviceCharge.toFixed(2),
      order.tipAmount.toFixed(2),
      order.totalAmount.toFixed(2),
      paid.toFixed(2),
      order.payments.map((p) => p.method).join(" | "),
    ]
      .map(escapeCsvCell)
      .join(",");
  };
  const rows: string[] = [];
  for (let part = await readPart(); part.length; part = part.length < EXPORT_PART ? [] : await readPart(part.at(-1)!.id)) {
    for (const order of part) rows.push(rowOf(order));
  }

  const name = restaurant.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "Restaurant";
  return {
    fileName: `${name}_Orders_${new Date().toISOString().slice(0, 10)}.csv`,
    csv: [headers.join(","), ...rows].join("\n"),
  };
}
