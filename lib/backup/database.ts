import type { Prisma } from "@prisma/client";
import type { BackupData } from "@/lib/backup/archive";
import { fieldsOf, selectFor, toJsonRow, toWriteData } from "@/lib/backup/fields";
import type { Occupied, PlanStep } from "@/lib/backup/plan";
import { AppError } from "@/lib/errors";
import { ENTITIES, type ModelName, type Row } from "@/lib/backup/registry";

const BATCH = 500;

/** A value bcrypt can never match, so a restored staff member cannot sign in. */
export const LOCKED_PASSWORD = "restore-locked";

export type Progress = (label: string, done: number, total: number) => void;

interface Delegate {
  findMany(args: object): Promise<Row[]>;
  createMany(args: object): Promise<unknown>;
  update(args: object): Promise<unknown>;
  deleteMany(args: object): Promise<unknown>;
  count(args: object): Promise<number>;
}

export const delegate = (tx: Prisma.TransactionClient, model: ModelName) =>
  (tx as unknown as Record<string, Delegate>)[model[0].toLowerCase() + model.slice(1)];

const chunks = <T>(items: T[]) =>
  Array.from({ length: Math.ceil(items.length / BATCH) }, (_, i) => items.slice(i * BATCH, (i + 1) * BATCH));

/** Entities whose table exists, so a workspace waiting for a database update can still be saved. */
export async function presentEntities(tx: Prisma.TransactionClient) {
  const rows = await tx.$queryRaw<{ name: string }[]>`SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema()`;
  const names = new Set(rows.map((row) => row.name));
  return ENTITIES.filter((spec) => names.has(spec.model));
}

/** An employee of another branch: enough to name them in this branch's records, and nothing private. */
const visitor = (row: Row): Row => ({
  ...row, phone: null, address: null, avatarUrl: null, assignedStationId: null, customRoleId: null, assignedZone: null, permissionOverrides: {}, workProfile: {},
});

/** Every record owned by one restaurant, as JSON values. */
export async function readWorkspace(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  onProgress?: Progress
): Promise<BackupData> {
  const data: BackupData = {};
  const entities = await presentEntities(tx);
  for (const [index, spec] of entities.entries()) {
    const rows: Row[] = [];
    let cursor: unknown;
    do {
      const page = await delegate(tx, spec.model).findMany({
        where: spec.scope(restaurantId),
        select: selectFor(spec.model),
        orderBy: { id: "asc" },
        take: BATCH * 4,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      rows.push(...page.map((row) => toJsonRow(spec.model, spec.model === "User" && row.restaurantId !== restaurantId ? visitor(row) : row)));
      cursor = page.length === BATCH * 4 ? page[page.length - 1].id : undefined;
    } while (cursor);
    data[spec.model] = rows;
    onProgress?.(spec.model, index + 1, entities.length);
  }
  return data;
}

/**
 * Finds which globally unique values from the backup already exist. `ignore` holds
 * records about to be deleted, so their values count as free.
 */
export async function findOccupied(
  tx: Prisma.TransactionClient,
  incoming: BackupData,
  ignore: BackupData = {}
): Promise<Occupied> {
  async function taken(model: ModelName, column: string, values: unknown[]) {
    const wanted = values.filter((v): v is string => typeof v === "string" && v !== "");
    const freed = new Set((ignore[model] ?? []).map((row) => row.id));
    const found = new Set<string>();
    for (const part of chunks(wanted)) {
      const rows = await delegate(tx, model).findMany({
        where: { [column]: { in: part } },
        select: { id: true, [column]: true },
      });
      rows.filter((row) => !freed.has(row.id)).forEach((row) => found.add(row[column] as string));
    }
    return found;
  }
  const values = (model: ModelName, column: string) => (incoming[model] ?? []).map((row) => row[column]);

  const ids: Occupied["ids"] = {};
  for (const spec of await presentEntities(tx)) ids[spec.model] = await taken(spec.model, "id", values(spec.model, "id"));
  return {
    ids,
    cardToken: ids.Membership ? await taken("Membership", "cardToken", values("Membership", "cardToken")) : new Set(),
    email: await taken("User", "email", values("User", "email").map((v) => String(v).toLowerCase())),
    qrCodeToken: await taken("Table", "qrCodeToken", values("Table", "qrCodeToken")),
    providerEventId: await taken("Payment", "providerEventId", values("Payment", "providerEventId")),
    receiptNumber: await taken("DigitalReceipt", "receiptNumber", values("DigitalReceipt", "receiptNumber")),
    riderCode: await taken("DeliveryRider", "riderCode", values("DeliveryRider", "riderCode")),
  };
}

/** Removes business records before a complete restore. Accounts and the workspace stay. */
export async function clearWorkspace(tx: Prisma.TransactionClient, restaurantId: string) {
  for (const spec of (await presentEntities(tx)).reverse()) {
    if (spec.model === "Restaurant" || spec.model === "User") continue;
    await delegate(tx, spec.model).deleteMany({ where: spec.scope(restaurantId) });
  }
}

export async function applySteps(tx: Prisma.TransactionClient, steps: PlanStep[], onProgress?: Progress) {
  const total = steps.reduce((sum, step) => sum + step.create.length + step.update.length, 0);
  let done = 0;
  const present = new Set((await presentEntities(tx)).map((spec) => spec.model));
  const missing = steps.filter((step) => step.create.length + step.update.length > 0 && !present.has(step.model));
  if (missing.length) throw new AppError(`This backup needs a database update first. Missing: ${missing.map((step) => step.model).join(", ")}.`, 409, "DATABASE_UPDATE_NEEDED");
  for (const step of steps) {
    if (!present.has(step.model)) continue;
    const table = delegate(tx, step.model);
    for (const part of chunks(step.create)) {
      await table.createMany({
        data: part.map((row) => ({
          ...toWriteData(step.model, row, "create"),
          ...(step.model === "User" ? { passwordHash: LOCKED_PASSWORD } : {}),
        })),
      });
      done += part.length;
      onProgress?.(step.model, done, total);
    }
    for (const { id, data } of step.update) {
      // Without an explicit value Prisma would stamp "now" and make the record look newer than it is.
      await table.update({ where: { id }, data: toWriteData(step.model, data, "update") });
      done += 1;
      if (done % 50 === 0 || done === total) onProgress?.(step.model, done, total);
    }
  }
  return done;
}

/** Confirms every planned record is present before the transaction commits. */
export async function verifySteps(tx: Prisma.TransactionClient, restaurantId: string, steps: PlanStep[]) {
  for (const step of steps.filter((s) => s.create.length)) {
    const scope = ENTITIES.find((spec) => spec.model === step.model)!.scope(restaurantId);
    const ids = step.create.map((row) => row.id as string);
    let found = 0;
    for (const part of chunks(ids)) {
      found += await delegate(tx, step.model).count({ where: { AND: [scope, { id: { in: part } }] } });
    }
    if (found !== ids.length) {
      throw new Error(`Verification failed: ${ids.length - found} ${step.model} record(s) are missing.`);
    }
  }
}

export const hasColumn = (model: ModelName, column: string) => fieldsOf(model).some((f) => f.name === column);
