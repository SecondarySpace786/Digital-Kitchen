import "server-only";
import { logError } from "@/lib/log";
import type { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { matchBalances } from "@/services/loyalty/ledger.service";
import { organizationReadyIn } from "@/services/organization/ready";
import { loyaltyReadyIn } from "@/services/loyalty/ready";
import { recordStaffActivitySafe } from "@/lib/activity";
import { LIMITS, parseBackup, type AssetEntry, type BackupData, type BackupDocument } from "@/lib/backup/archive";
import { extensionFor, imageReferences, restoredName } from "@/lib/backup/assets";
import { assessAccess } from "@/lib/backup/authorize";
import { decrypt, isEncrypted } from "@/lib/backup/crypto";
import {
  applySteps,
  clearWorkspace,
  findOccupied,
  LOCKED_PASSWORD,
  readWorkspace,
  verifySteps,
  type Progress,
} from "@/lib/backup/database";
import { planRestore, type RestorePlan } from "@/lib/backup/plan";
import { CONTACT_FIELDS, MODULES, PAYMENT_DESTINATION_FIELDS, type ModuleId, type Row } from "@/lib/backup/registry";
import { getBackupStorage } from "@/lib/backup/storage";
import { containsDemoData } from "@/lib/demo/detect";
import { isDemoRestaurant } from "@/lib/demo/sandbox";
import { validateDocument } from "@/lib/backup/validate";
import { deleteTenantImage, isCloudinaryConfigured, uploadTenantImage } from "@/lib/cloudinary";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { createSafetyBackup, readStoredBackup } from "@/services/backup.service";
import { organizationReady } from "@/services/organization/ready";

const moduleIds = MODULES.map((m) => m.id) as [ModuleId, ...ModuleId[]];

export const restoreRequestSchema = z
  .object({
    uploadId: z.string().regex(/^[a-f0-9]{32}$/).optional(),
    backupId: z.string().max(100).optional(),
    password: z.string().max(200).optional(),
    mode: z.enum(["merge", "complete", "selective", "migrate"]).default("merge"),
    modules: z.array(z.enum(moduleIds)).default([]),
    confirmPaymentDestinations: z.boolean().default(false),
    keepContactDetails: z.boolean().default(false),
    accountPassword: z.string().max(200).optional(),
    confirmReplace: z.boolean().default(false),
    confirmMigration: z.boolean().default(false),
  })
  .refine((v) => Boolean(v.uploadId) !== Boolean(v.backupId), "Choose one backup file.");

export type RestoreRequest = z.infer<typeof restoreRequestSchema>;

export interface Actor {
  restaurantId: string;
  userId: string;
  role: string;
}

const UPLOAD_PART = 3 * 1024 * 1024;
const MAX_PARTS = Math.ceil(LIMITS.fileBytes / UPLOAD_PART);
const uploadPrefix = (restaurantId: string) => `uploads/${restaurantId}`;

/**
 * New orders wait from here until the restore ends. One that slipped in after the safety backup
 * would be in neither copy, so the restore stops and nothing changes.
 */
async function assertNoNewOrders(tx: Prisma.TransactionClient, restaurantId: string, since: Date) {
  await tx.$queryRaw`SELECT "id" FROM "Restaurant" WHERE "id" = ${restaurantId} FOR UPDATE`;
  if (await tx.order.count({ where: { restaurantId, createdAt: { gte: since } } })) {
    throw new ConflictError("New orders arrived while the restore was being prepared. Nothing was changed. Pause ordering and try again.");
  }
}

/** Uploads arrive in parts because one request cannot carry a large file. */
export async function saveUploadPart(restaurantId: string, uploadId: string, index: number, data: Uint8Array) {
  if (!/^[a-f0-9]{32}$/.test(uploadId) || !Number.isInteger(index) || index < 0 || index >= MAX_PARTS) {
    throw new AppError("The backup file is too large.", 413, "FILE_TOO_LARGE");
  }
  if (!data.length || data.length > UPLOAD_PART) {
    throw new AppError("Invalid upload part.", 413, "FILE_TOO_LARGE");
  }
  const storage = getBackupStorage();
  if (index === 0) {
    // A new upload replaces abandoned ones.
    for (const old of await storage.list(uploadPrefix(restaurantId))) await storage.delete(old.key);
  }
  await storage.put(`${uploadPrefix(restaurantId)}/${uploadId}-${String(index).padStart(3, "0")}`, data);
}

async function readUpload(restaurantId: string, uploadId: string) {
  const storage = getBackupStorage();
  const parts = (await storage.list(uploadPrefix(restaurantId)))
    .filter((o) => o.key.slice(o.key.lastIndexOf("/") + 1).startsWith(`${uploadId}-`))
    .sort((a, b) => a.key.localeCompare(b.key));
  if (!parts.length) throw new NotFoundError("The uploaded file has expired. Upload it again.");
  const buffers: Buffer[] = [];
  for (const part of parts) buffers.push((await storage.get(part.key))!);
  return Buffer.concat(buffers);
}

export async function discardUpload(restaurantId: string, uploadId: string) {
  const storage = getBackupStorage();
  for (const part of await storage.list(uploadPrefix(restaurantId))) {
    if (part.key.includes(uploadId)) await storage.delete(part.key);
  }
}

async function loadDocument(restaurantId: string, request: RestoreRequest) {
  let bytes = request.backupId
    ? await readStoredBackup(restaurantId, request.backupId)
    : await readUpload(restaurantId, request.uploadId!);
  const size = bytes.length;
  const passwordProtected = isEncrypted(bytes);
  if (passwordProtected) {
    if (!request.password) {
      throw new AppError("Enter the backup password to open this file.", 400, "PASSWORD_REQUIRED");
    }
    bytes = decrypt(bytes, request.password);
  }
  return { document: parseBackup(bytes), passwordProtected, size };
}

async function open(actor: Actor, request: RestoreRequest) {
  const loaded = await loadDocument(actor.restaurantId, request);
  const access = assessAccess({ ...actor, ...loaded, mode: request.mode });
  if (access.refusal) throw new ForbiddenError(access.refusal);
  if (containsDemoData(loaded.document.data) && !(await isDemoRestaurant(actor.restaurantId))) {
    throw new ForbiddenError("This backup holds demo data. It can only be restored into a demo workspace.");
  }
  const { data, errors } = validateDocument(loaded.document);
  return { ...loaded, access, data, errors };
}

/** Decides what happens to each backed-up image without uploading anything. */
function imagePlanner(document: BackupDocument, current: BackupData, foreign: boolean) {
  const existing = [...imageReferences(current).keys()];
  const assets = new Map(document.manifest.assets.map((asset) => [asset.url, asset]));
  const pending = new Map<string, AssetEntry>();

  const resolve = (url: string) => {
    const asset = assets.get(url);
    if (asset) {
      const restored = existing.find((other) => other.includes(restoredName(asset)));
      if (restored) return restored;
      if (!foreign && existing.includes(url)) return url;
      const marker = `pending:${restoredName(asset)}`;
      pending.set(marker, asset);
      return marker;
    }
    // Without the file, a web address can still work; another workspace's local file cannot.
    return url.startsWith("https://") || !foreign ? url : null;
  };
  return { resolve, pending };
}

function markersIn(plan: RestorePlan) {
  const text = JSON.stringify(plan.steps);
  return new Set(text.match(/pending:restored-[a-f0-9]{32}/g) ?? []);
}

interface PlanContext {
  actor: Actor;
  request: RestoreRequest;
  data: BackupData;
  current: BackupData;
  foreign: boolean;
  resolveImage: (url: string) => string | null;
  tx: Parameters<typeof findOccupied>[0];
}

/** Clearing customers also unlinks them from the same people in other branches, so the links are put back afterwards. */
async function rememberLinks(tx: PlanContext["tx"], restaurantId: string) {
  if (!(await organizationReadyIn(tx))) return null;
  const links = await tx.organizationCustomerLink.findMany({ where: { restaurantId } });
  return async () => {
    const back = new Set((await tx.customer.findMany({ where: { id: { in: links.map((l) => l.customerId) }, restaurantId }, select: { id: true } })).map((c) => c.id));
    await tx.organizationCustomerLink.createMany({ data: links.filter((l) => back.has(l.customerId)), skipDuplicates: true });
  };
}

/** People of the other branches who are named in the file but left no record here any more. */
async function colleagues(tx: PlanContext["tx"], restaurantId: string, data: BackupData, current: BackupData): Promise<Row[]> {
  if (!(await organizationReadyIn(tx))) return [];
  const here = new Set(current.User?.map((u) => u.id));
  const wanted = (data.User ?? []).map((u) => String(u.id)).filter((userId) => !here.has(userId));
  if (!wanted.length) return [];
  return tx.user.findMany({ where: { id: { in: wanted }, restaurant: { branch: { is: { organization: { branches: { some: { restaurantId } } } } } } }, select: { id: true, restaurantId: true, email: true, role: true } });
}

async function buildPlan({ actor, request, data, current, foreign, resolveImage, tx }: PlanContext) {
  const complete = request.mode === "complete";
  // Complete restore replaces business records but never accounts or the workspace itself.
  const replaced: BackupData = complete ? { ...current, Restaurant: [], User: [] } : {};
  const people = [...(current.User ?? []), ...(await colleagues(tx, actor.restaurantId, data, current))];
  const remaining: BackupData = { ...(complete ? { Restaurant: current.Restaurant } : current), User: people };
  return planRestore({
    incoming: data,
    current: remaining,
    replaced,
    restaurantId: actor.restaurantId,
    mode: request.mode,
    modules: new Set(request.modules),
    foreign,
    confirmPaymentDestinations: request.confirmPaymentDestinations,
    keepContactDetails: request.keepContactDetails,
    occupied: await findOccupied(tx, data, replaced),
    resolveImage,
    now: new Date(),
  });
}

export function integrationChecklist() {
  const set = (...names: string[]) => names.every((name) => Boolean(process.env[name]?.trim()));
  return [
    { name: "Gmail SMTP", configured: set("SMTP_USER", "SMTP_PASS") },
    { name: "Resend email", configured: set("RESEND_API_KEY") },
    { name: "WhatsApp Cloud API", configured: set("WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID") },
    { name: "Payment gateway (Stripe)", configured: set("STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET") },
    { name: "Image storage (Cloudinary)", configured: isCloudinaryConfigured() },
    { name: "Public app URL", configured: set("NEXT_PUBLIC_APP_URL") },
  ];
}

/** Validates a backup and reports what a restore would do, writing nothing. */
export async function previewRestore(actor: Actor, request: RestoreRequest) {
  const { document, data, errors, access, size, passwordProtected } = await open(actor, request);
  const current = await readWorkspace(prisma, actor.restaurantId);
  const images = imagePlanner(document, current, access.foreign);
  const plan = errors.length
    ? null
    : await buildPlan({ actor, request, data, current, foreign: access.foreign, resolveImage: images.resolve, tx: prisma });

  const incoming = data.Restaurant?.[0] ?? {};
  const pick = (fields: string[]) =>
    Object.fromEntries(fields.flatMap((f) => (incoming[f] ? [[f, String(incoming[f])]] : [])));
  const { manifest } = document;

  return {
    restaurantName: manifest.restaurant.name,
    createdAt: manifest.createdAt,
    version: document.legacy ? "1.0 (legacy)" : String(manifest.schemaVersion),
    kind: manifest.kind,
    size,
    totalRecords: Object.values(data).reduce((sum, rows) => sum + rows.length, 0),
    totalImages: manifest.assets.length,
    missingAssets: manifest.missingAssets,
    compatible: true,
    integrity: errors.length ? "failed" : document.legacy ? "unsigned legacy file" : "verified",
    passwordProtected,
    foreign: access.foreign,
    needsAccountPassword: access.needsAccountPassword,
    errors,
    summary: plan?.summary ?? [],
    conflicts: plan?.conflicts.slice(0, 200) ?? [],
    warnings: [...(plan?.warnings ?? []), ...(await movedSince(actor.restaurantId, request.mode, manifest.createdAt))],
    requiredModules: plan?.requiredModules ?? [],
    contactDetails: pick(CONTACT_FIELDS),
    paymentDestinations: pick(PAYMENT_DESTINATION_FIELDS),
  };
}

/** Goods that travelled between branches after the backup are not in it, so the stock has to be counted after a complete restore. */
async function movedSince(restaurantId: string, mode: RestoreRequest["mode"], createdAt: string) {
  if (mode !== "complete" || !(await organizationReady())) return [];
  const where = { createdAt: { gte: new Date(createdAt) }, action: { in: ["dispatch", "receive", "takeBack", "settle"] } };
  const transfers = await prisma.stockTransfer.findMany({ where: { OR: [{ fromId: restaurantId }, { toId: restaurantId }], events: { some: where } }, select: { number: true }, orderBy: { number: "asc" } });
  if (!transfers.length) return [];
  const numbers = transfers.slice(0, 10).map((t) => t.number).join(", ");
  return [`Goods moved to or from other branches after this backup was made: ${numbers}${transfers.length > 10 ? ` and ${transfers.length - 10} more` : ""}. The stock goes back to the day of the backup, so count these goods after the restore.`];
}

export type RestorePreview = Awaited<ReturnType<typeof previewRestore>>;

async function assertAccountPassword(userId: string, password: string | undefined) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user || !password || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new ForbiddenError("Enter your own account password to confirm this restore.");
  }
}

/** Uploads the images the plan needs and returns marker → new URL. */
async function uploadImages(
  restaurantId: string,
  document: BackupDocument,
  needed: Set<string>,
  pending: Map<string, AssetEntry>,
  uploaded: Array<{ url: string; publicId: string }>,
  onProgress: Progress
) {
  const urls = new Map<string, string>();
  let done = 0;
  for (const marker of needed) {
    const asset = pending.get(marker)!;
    const bytes = new Uint8Array(document.files.get(asset.path)!);
    const result = await uploadTenantImage({
      file: new File([bytes], "image", { type: asset.mime }),
      ext: extensionFor(asset.mime),
      restaurantId,
      folder: "restored",
      name: restoredName(asset),
    });
    uploaded.push(result);
    urls.set(marker, result.url);
    onProgress("Restoring images", ++done, needed.size);
  }
  return urls;
}

export async function runRestore(actor: Actor, request: RestoreRequest, onProgress: Progress = () => {}) {
  onProgress("Validating backup", 0, 1);
  const { document, data, errors, access } = await open(actor, request);
  if (errors.length) {
    throw new AppError(`This backup failed validation: ${errors[0]}`, 400, "INVALID_BACKUP_FILE", errors);
  }
  if (request.mode === "selective" && !request.modules.length) {
    throw new AppError("Select at least one module to restore.", 400);
  }
  if (request.mode === "complete" && !request.confirmReplace) {
    throw new ConflictError("Confirm that current records will be replaced.");
  }
  if (access.foreign && !request.confirmMigration) {
    throw new ConflictError("Confirm that you are authorized to move this restaurant's data into your account.");
  }
  if (access.needsAccountPassword) await assertAccountPassword(actor.userId, request.accountPassword);

  onProgress("Checking compatibility", 1, 1);
  const startedAt = new Date();
  const safetyBackup =
    request.mode === "complete"
      ? await createSafetyBackup(actor.restaurantId, (label, done, total) =>
          onProgress(`Safety backup: ${label}`, done, total)
        )
      : null;

  onProgress("Mapping relationships", 0, 1);
  const before = await readWorkspace(prisma, actor.restaurantId);
  const moved = await movedSince(actor.restaurantId, request.mode, document.manifest.createdAt);
  const images = imagePlanner(document, before, access.foreign);
  const context = { actor, request, data, foreign: access.foreign };
  const draft = await buildPlan({ ...context, current: before, resolveImage: images.resolve, tx: prisma });

  const uploaded: Array<{ url: string; publicId: string }> = [];
  try {
    const urls = await uploadImages(actor.restaurantId, document, markersIn(draft), images.pending, uploaded, onProgress);
    const resolveImage = (url: string) => {
      const resolved = images.resolve(url);
      return resolved?.startsWith("pending:") ? (urls.get(resolved) ?? null) : resolved;
    };

    const plan = await prisma.$transaction(
      async (tx) => {
        // Serializes restores of one restaurant, so two runs cannot both insert the same records.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${actor.restaurantId}))`;
        if (request.mode === "complete") await assertNoNewOrders(tx, actor.restaurantId, startedAt);
        const current = await readWorkspace(tx, actor.restaurantId);
        const finalPlan = await buildPlan({ ...context, current, resolveImage, tx });
        const keepLinks = request.mode === "complete" ? await rememberLinks(tx, actor.restaurantId) : null;
        if (request.mode === "complete") await clearWorkspace(tx, actor.restaurantId);
        await applySteps(tx, finalPlan.steps, (model, done, total) => onProgress(`Restoring ${model}`, done, total));
        await keepLinks?.();
        onProgress("Verifying restored data", 0, 1);
        await verifySteps(tx, actor.restaurantId, finalPlan.steps);
        if (await loyaltyReadyIn(tx)) await matchBalances(tx, actor.restaurantId, "Balance kept when a backup was restored");
        await recordStaffActivitySafe(tx, {
          restaurantId: actor.restaurantId,
          userId: actor.userId,
          action: `Restored a backup (${request.mode})`,
          entityType: "Backup",
          metadata: {
            sourceRestaurant: document.manifest.restaurant.name,
            backupDate: document.manifest.createdAt,
            crossAccount: access.foreign,
          },
        });
        return finalPlan;
      },
      { timeout: 240_000, maxWait: 15_000 }
    );

    if (request.uploadId) await discardUpload(actor.restaurantId, request.uploadId).catch(() => {});
    const restaurant = await prisma.restaurant.findUniqueOrThrow({
      where: { id: actor.restaurantId },
      select: { slug: true },
    });
    onProgress("Restoration completed", 1, 1);
    return {
      summary: plan.summary,
      warnings: [...plan.warnings, ...moved],
      conflicts: plan.conflicts.length,
      missingAssets: document.manifest.missingAssets,
      safetyBackupId: safetyBackup?.id ?? null,
      integrations: integrationChecklist(),
      reprintQrCodes: access.foreign || document.manifest.restaurant.slug !== restaurant.slug,
      publicLinks: [`/r/${restaurant.slug}/t/…`, `/delivery/${restaurant.slug}`, `/book/${restaurant.slug}`, `/reviews/${restaurant.slug}`],
    };
  } catch (error) {
    // The transaction rolled back; remove the files it will never reference.
    for (const file of uploaded) {
      await deleteTenantImage({ restaurantId: actor.restaurantId, publicId: file.publicId, url: file.url });
    }
    if (error instanceof AppError) throw error;
    logError("RESTORE_FAILED", error);
    const reason = error instanceof Error ? error.message.split("\n").pop() : "Unknown error";
    throw new AppError(`Restore failed and nothing was changed. ${reason}`, 500, "RESTORE_FAILED");
  }
}

export type RestoreResult = Awaited<ReturnType<typeof runRestore>>;

export const listStaffAwaitingReinvite = (restaurantId: string) =>
  prisma.user.findMany({
    // An employee who signs in by PIN also has no password, so is not waiting for one.
    where: { restaurantId, passwordHash: LOCKED_PASSWORD, pinHash: null },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });

export const reinviteSchema = z.object({
  userId: z.string().min(1),
  email: z.email().max(200).transform((v) => v.trim().toLowerCase()),
  password: z.string().min(8, "Use at least 8 characters.").max(100),
});

/** Gives one restored staff record a sign-in chosen by the current owner. */
export async function reinviteStaff(actor: Actor, input: z.infer<typeof reinviteSchema>) {
  if (actor.role !== "OWNER") throw new ForbiddenError("Only the restaurant owner can reinvite staff.");
  const member = await prisma.user.findFirst({
    where: { id: input.userId, restaurantId: actor.restaurantId, passwordHash: LOCKED_PASSWORD, pinHash: null },
  });
  if (!member) throw new NotFoundError("Staff member not found.");
  const taken = await prisma.user.findFirst({ where: { email: input.email, NOT: { id: member.id } } });
  if (taken) throw new ConflictError("An account with this email already exists.");

  await prisma.user.update({
    where: { id: member.id },
    data: { email: input.email, passwordHash: await bcrypt.hash(input.password, 12), isActive: true },
  });
  await recordStaffActivitySafe(prisma, {
    restaurantId: actor.restaurantId,
    userId: actor.userId,
    action: `Reinvited restored staff member ${member.name}`,
    entityType: "User",
    entityId: member.id,
  });
}
