import "server-only";
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { strToU8, zipSync, type Zippable } from "fflate";
import { z } from "zod";
import { decrypt, encrypt, serverSecret, sha256 } from "@/lib/backup/crypto";
import { fileResponse } from "@/lib/file-response";
import { backupStorageKind, getBackupStorage } from "@/lib/backup/storage";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { assertFreshLogin } from "@/lib/fresh-login";
import { logError } from "@/lib/log";
import { parseOrganizationSettings } from "@/lib/organization/settings";
import { prisma } from "@/lib/prisma";
import { createBackup, deleteBackup, readStoredBackup } from "@/services/backup.service";
import { id, isOrganizationOwner, logOrganization, orgAction, requireEverywhere, type OrgActor, type OrgResource } from "./context";

const KINDS = { ORGANIZATION: "Whole organization", BRANCHES: "Chosen branches", CONFIGURATION: "Setup only" } as const;
type Kind = keyof typeof KINDS;

interface SetBranch { id: string; code: string; name: string; kind: string; status: "WAITING" | "OK" | "PARTIAL" | "FAILED"; backupId: string | null; records: number; note: string | null }
type Records = Record<string, Record<string, unknown>[]>;
interface BackupSet {
  version: 1; id: string; organizationId: string; organizationName: string; kind: Kind; createdAt: string; createdBy: string; finishedAt: string | null;
  branches: SetBranch[];
  configuration: { organization: Record<string, unknown>; branches: Record<string, unknown>[]; access: Record<string, unknown>[] } | null;
  records: Records | null;
  checksum: string;
}

const SET_ID = /^\d{14}-[a-f0-9]{8}$/;
const folder = (organizationId: string) => `organizations/${organizationId}`;
/** The list is read often, so the heavy part is kept in a file of its own. */
const headKey = (organizationId: string, setId: string) => `${folder(organizationId)}/${setId}.head`;
const bodyKey = (organizationId: string, setId: string) => `${folder(organizationId)}/${setId}.body`;
type Head = Omit<BackupSet, "configuration" | "records">;

const pack = (value: unknown) => encrypt(Buffer.from(JSON.stringify(value)), serverSecret());
async function unpack<T>(key: string): Promise<T | null> {
  const stored = await getBackupStorage().get(key);
  return stored && (JSON.parse(decrypt(stored, serverSecret()).toString("utf8")) as T);
}

/** What belongs to the organization itself and is in no branch backup. Parents come before their children. */
const RECORDS = [
  ["OrganizationCustomer", (o) => ({ organizationId: o })], ["OrganizationCustomerLink", (o) => ({ person: { organizationId: o } })], ["SharedRecord", (o) => ({ organizationId: o })], ["MenuUpdate", (o) => ({ organizationId: o })],
  ["StockTransfer", (o) => ({ organizationId: o })], ["StockTransferItem", (o) => ({ transfer: { organizationId: o } })], ["StockTransferEvent", (o) => ({ transfer: { organizationId: o } })],
  ["PurchaseRequest", (o) => ({ organizationId: o })], ["PurchaseRequestItem", (o) => ({ request: { organizationId: o } })],
  ["BranchFundsTransfer", (o) => ({ organizationId: o })], ["BranchEntry", (o) => ({ organizationId: o })], ["StaffMove", (o) => ({ organizationId: o })], ["OrganizationEvent", (o) => ({ organizationId: o })],
] as const satisfies readonly (readonly [Prisma.ModelName, (organizationId: string) => object])[];
const PARENTS: Partial<Record<string, readonly [field: string, model: Prisma.ModelName]>> = {
  OrganizationCustomerLink: ["organizationCustomerId", "OrganizationCustomer"], StockTransferItem: ["transferId", "StockTransfer"], StockTransferEvent: ["transferId", "StockTransfer"], PurchaseRequestItem: ["requestId", "PurchaseRequest"],
};
const idOf = (model: string) => (model === "OrganizationCustomerLink" ? "customerId" : "id");
const BRANCH_FIELDS = ["restaurantId", "fromId", "toId", "counterpartId"];

interface Table { findMany: (args: object) => Promise<Record<string, unknown>[]>; createMany: (args: object) => Promise<{ count: number }> }
const table = (db: Prisma.TransactionClient, model: string) => (db as unknown as Record<string, Table>)[model[0].toLowerCase() + model.slice(1)];

const readRecords = (organizationId: string) => prisma.$transaction(async (tx) => {
  const records: Records = {};
  for (const [model, where] of RECORDS) records[model] = await table(tx, model).findMany({ where: where(organizationId), orderBy: { [idOf(model)]: "asc" } });
  return records;
}, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000, maxWait: 15_000 });

async function readConfiguration(organizationId: string): Promise<NonNullable<BackupSet["configuration"]>> {
  const [organization, branches, grants] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    prisma.branch.findMany({ where: { organizationId }, orderBy: { code: "asc" }, include: { restaurant: { select: { name: true, slug: true } } } }),
    prisma.organizationGrant.findMany({ where: { organizationId, revokedAt: null }, select: { role: true, scope: true, branchIds: true, region: true, startsAt: true, endsAt: true, user: { select: { name: true, email: true } } } }),
  ]);
  return { organization, branches, access: grants };
}

async function readHead(actor: OrgActor, setId: string) {
  if (!SET_ID.test(setId)) throw new NotFoundError("Backup not found.");
  const head = await unpack<Head>(headKey(actor.organization.id, setId));
  if (!head || head.organizationId !== actor.organization.id) throw new NotFoundError("Backup not found.");
  head.branches.forEach((b) => actor.at(b.id, "org.backup"));
  return head;
}
const readBody = async (actor: OrgActor, head: Head) => {
  const body = await unpack<Pick<BackupSet, "configuration" | "records">>(bodyKey(actor.organization.id, head.id));
  if (!body || sha256(JSON.stringify(body)) !== head.checksum) throw new AppError("The head office part of this backup is damaged. Its branch files can still be used.", 409, "BACKUP_DAMAGED");
  return body;
};

const startSchema = z.object({ kind: z.enum(Object.keys(KINDS) as [Kind, ...Kind[]]), branchIds: z.array(id).max(500).default([]) });

async function start(actor: OrgActor, { kind, branchIds }: z.infer<typeof startSchema>) {
  assertFreshLogin(actor);
  if (kind !== "BRANCHES") requireEverywhere(actor, "org.backup");
  const chosen = kind === "CONFIGURATION" ? [] : kind === "ORGANIZATION" ? actor.branches : [...new Set(branchIds)].map((branchId) => actor.at(branchId, "org.backup"));
  if (kind === "BRANCHES" && !chosen.length) throw new ConflictError("Choose at least one branch.");
  const now = new Date();
  const setId = `${now.toISOString().replace(/\D/g, "").slice(0, 14)}-${randomBytes(4).toString("hex")}`;
  const body = JSON.parse(JSON.stringify({ configuration: kind === "BRANCHES" ? null : await readConfiguration(actor.organization.id), records: kind === "ORGANIZATION" ? await readRecords(actor.organization.id) : null }));
  const head: Head = {
    version: 1, id: setId, organizationId: actor.organization.id, organizationName: actor.organization.name, kind, createdAt: now.toISOString(), createdBy: actor.name, finishedAt: chosen.length ? null : now.toISOString(),
    branches: chosen.map((b) => ({ id: b.id, code: b.code, name: b.name, kind: b.kind, status: "WAITING", backupId: null, records: 0, note: null })), checksum: sha256(JSON.stringify(body)),
  };
  const storage = getBackupStorage();
  await storage.put(bodyKey(actor.organization.id, setId), pack(body));
  await storage.put(headKey(actor.organization.id, setId), pack(head));
  await logOrganization(prisma, actor, { kind: "BACKUP", action: `Started a backup: ${KINDS[kind].toLowerCase()}`, refId: setId, details: { branches: chosen.map((b) => b.code) } });
  return head;
}

const STEP_MS = 40_000;
/** Saves the next branches. The screen asks again until all are done, so many branches never hit a time limit. */
async function step(actor: OrgActor, setId: string) {
  const head = await readHead(actor, setId);
  const until = Date.now() + STEP_MS;
  for (const branch of head.branches) {
    if (branch.status !== "WAITING") continue;
    if (Date.now() > until) break;
    try {
      const made = await createBackup(branch.id, { kind: "manual", format: "zip", includeFiles: true, userId: actor.userId });
      Object.assign(branch, { status: made.status === "ok" ? "OK" : "PARTIAL", backupId: made.id, records: made.records, note: made.missingAssets.length ? `${made.missingAssets.length} pictures could not be read.` : null });
    } catch (error) {
      logError("ORGANIZATION_BACKUP", error);
      Object.assign(branch, { status: "FAILED", note: error instanceof AppError ? error.message : "It could not be saved." });
    }
    if (head.branches.every((b) => b.status !== "WAITING")) head.finishedAt = new Date().toISOString();
    await getBackupStorage().put(headKey(actor.organization.id, setId), pack(head));
  }
  return head;
}

async function list(actor: OrgActor) {
  const stored = (await getBackupStorage().list(folder(actor.organization.id))).filter((f) => f.key.endsWith(".head"));
  const heads = await Promise.all(stored.sort((a, b) => (a.key < b.key ? 1 : -1)).slice(0, 50).map((f) => unpack<Head>(f.key).catch(() => null)));
  const mine = new Set(actor.where("org.backup").map((b) => b.id));
  return {
    kinds: KINDS, storage: backupStorageKind(), everywhere: actor.canEverywhere("org.backup"), mayRestore: isOrganizationOwner(actor),
    branches: actor.where("org.backup").map((b) => ({ id: b.id, name: b.name, code: b.code, kind: b.kind })),
    sets: heads.filter((h): h is Head => !!h && h.branches.every((b) => mine.has(b.id)) && (h.kind === "BRANCHES" || actor.canEverywhere("org.backup"))),
  };
}

/** Everything in one ZIP. Each branch file inside can be restored on its own. */
async function download(actor: OrgActor, setId: string, branchId: string | null) {
  assertFreshLogin(actor);
  const head = await readHead(actor, setId);
  const wanted = head.branches.filter((b) => b.backupId && (!branchId || b.id === branchId));
  if (branchId && !wanted.length) throw new NotFoundError("This backup has no file of that branch.");
  const safe = (value: string) => value.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "backup";
  await logOrganization(prisma, actor, { kind: "BACKUP", branchId, action: "Downloaded a backup", refId: setId });
  if (branchId) return fileResponse(await readStoredBackup(branchId, wanted[0].backupId!), `${safe(wanted[0].name)}_${head.id}.zip`, "application/zip");
  const files: Zippable = { "manifest.json": strToU8(JSON.stringify(head, null, 2)), "head-office.json": strToU8(JSON.stringify(await readBody(actor, head), null, 2)) };
  for (const branch of wanted) files[`branches/${safe(branch.code)}.zip`] = [await readStoredBackup(branch.id, branch.backupId!), { level: 0 }];
  return fileResponse(zipSync(files), `${safe(head.organizationName)}_Organization_${head.id}.zip`, "application/zip");
}

const clean = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null));

/** What a restore of the head office part would add. Records that are still there are never changed. */
async function missing(db: Prisma.TransactionClient, actor: OrgActor, records: Records) {
  const branches = new Set(actor.branches.map((b) => b.id));
  const known = new Map<string, Set<string>>();
  const customers = new Set((await db.customer.findMany({ where: { id: { in: (records.OrganizationCustomerLink ?? []).map((l) => String(l.customerId)) } }, select: { id: true } })).map((c) => c.id));
  const plan: { model: string; rows: Record<string, unknown>[]; existing: number; skipped: number }[] = [];
  for (const [model] of RECORDS) {
    const rows = records[model] ?? [], key = idOf(model);
    const here = new Set((await table(db, model).findMany({ where: { [key]: { in: rows.map((r) => String(r[key])) } }, select: { [key]: true } })).map((r) => String(r[key])));
    const parent = PARENTS[model];
    const fits = (row: Record<string, unknown>) => BRANCH_FIELDS.every((f) => typeof row[f] !== "string" || branches.has(String(row[f])))
      && (!parent || known.get(parent[1])!.has(String(row[parent[0]]))) && (model !== "OrganizationCustomerLink" || customers.has(String(row.customerId)));
    const taken = await takenSince(db, actor.organization.id, model, rows);
    const add = rows.filter((r) => !here.has(String(r[key])) && !taken.has(String(r.id)) && fits(r));
    known.set(model, new Set([...here, ...add.map((r) => String(r[key]))]));
    plan.push({ model, rows: add, existing: here.size, skipped: rows.length - here.size - add.length });
  }
  return plan;
}

/** Numbers and contacts that only one record of an organization can have. */
const UNIQUE: Partial<Record<string, string[]>> = { OrganizationCustomer: ["phone", "email"], StockTransfer: ["number"], PurchaseRequest: ["number"], BranchFundsTransfer: ["number"] };

/** Records whose number or contact was given to another record since the backup. */
async function takenSince(db: Prisma.TransactionClient, organizationId: string, model: string, rows: Record<string, unknown>[]) {
  const taken = new Set<string>();
  for (const field of UNIQUE[model] ?? []) {
    const values = rows.map((r) => r[field]).filter((v) => typeof v === "string");
    const now = values.length ? await table(db, model).findMany({ where: { organizationId, [field]: { in: values } }, select: { id: true, [field]: true } }) : [];
    for (const row of rows) if (now.some((n) => n[field] === row[field] && n.id !== row.id)) taken.add(String(row.id));
  }
  return taken;
}

const LABELS: Record<string, string> = {
  OrganizationCustomer: "People known to several branches", OrganizationCustomerLink: "Customer links", SharedRecord: "Links between branch menus", MenuUpdate: "Menu updates", StockTransfer: "Stock transfers", StockTransferItem: "Transferred items", StockTransferEvent: "Transfer history",
  PurchaseRequest: "Purchase requests", PurchaseRequestItem: "Requested items", BranchFundsTransfer: "Money between branches", BranchEntry: "Inter-branch balances", StaffMove: "Staff transfers", OrganizationEvent: "Head office history",
};

const configurationChanges = (actor: OrgActor, saved: NonNullable<BackupSet["configuration"]>) => {
  const before = actor.organization.settings as unknown as Record<string, unknown>;
  const after = parseOrganizationSettings(saved.organization.settings) as unknown as Record<string, unknown>;
  return Object.keys(after).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
};

async function preview(actor: OrgActor, setId: string) {
  const head = await readHead(actor, setId);
  const body = await readBody(actor, head);
  const plan = body.records ? await missing(prisma, actor, body.records) : [];
  return {
    id: head.id, createdAt: head.createdAt, records: plan.map((p) => ({ name: LABELS[p.model], add: p.rows.length, existing: p.existing, skipped: p.skipped })),
    settings: body.configuration ? configurationChanges(actor, body.configuration) : [], access: body.configuration?.access.length ?? 0,
  };
}

const restoreSchema = z.object({ id: z.string(), records: z.boolean(), settings: z.boolean(), confirm: z.literal(true, "Confirm that you looked at the preview.") });

/** Adds missing head office records and, when asked, the shared rules. Nobody's access ever comes back from a backup. */
async function restore(actor: OrgActor, input: z.infer<typeof restoreSchema>) {
  assertFreshLogin(actor);
  if (!isOrganizationOwner(actor)) throw new ConflictError("Only an owner can restore a backup.");
  if (!input.records && !input.settings) throw new ConflictError("Choose what to restore.");
  const head = await readHead(actor, input.id);
  const body = await readBody(actor, head);
  const added = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id" = ${actor.organization.id} FOR UPDATE`;
    let count = 0;
    if (input.records && body.records) {
      for (const { model, rows } of await missing(tx, actor, body.records)) {
        for (let i = 0; i < rows.length; i += 500) count += (await table(tx, model).createMany({ data: rows.slice(i, i + 500).map(clean), skipDuplicates: true })).count;
      }
    }
    if (input.settings && body.configuration) await tx.organization.update({ where: { id: actor.organization.id }, data: { settings: parseOrganizationSettings(body.configuration.organization.settings) as unknown as Prisma.InputJsonValue } });
    await logOrganization(tx, actor, { kind: "BACKUP", action: `Restored a head office backup (${[input.records && `${count} records`, input.settings && "shared rules"].filter(Boolean).join(", ")})`, refId: head.id });
    return count;
  }, { timeout: 120_000, maxWait: 15_000 });
  return { added };
}

export const backupResource = {
  any: ["org.backup"],
  read: async (actor, query) => {
    const wanted = query.get("download");
    if (wanted) return download(actor, wanted, query.get("of"));
    const shown = query.get("preview");
    return shown ? preview(actor, shown) : list(actor);
  },
  actions: {
    start: orgAction(["org.backup"], startSchema, start),
    step: orgAction(["org.backup"], z.object({ id: z.string() }), (actor, input) => step(actor, input.id)),
    restore: orgAction(["org.backup"], restoreSchema, restore),
    remove: orgAction(["org.backup"], z.object({ id: z.string() }), async (actor, input) => {
      assertFreshLogin(actor);
      const head = await readHead(actor, input.id);
      if (head.kind !== "BRANCHES") requireEverywhere(actor, "org.backup");
      for (const branch of head.branches) if (branch.backupId) await deleteBackup(branch.id, actor.userId, branch.backupId);
      const storage = getBackupStorage();
      await storage.delete(bodyKey(actor.organization.id, head.id));
      await storage.delete(headKey(actor.organization.id, head.id));
      await logOrganization(prisma, actor, { kind: "BACKUP", action: "Deleted a backup", refId: head.id });
    }),
  },
} satisfies OrgResource;
