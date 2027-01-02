import "server-only";
import { randomBytes } from "node:crypto";
import type { BackupData } from "@/lib/backup/archive";
import { sha256 } from "@/lib/backup/crypto";
import { fieldsOf, type FieldInfo } from "@/lib/backup/fields";
import {
  CONTACT_FIELDS,
  ENTITIES,
  PAYMENT_DESTINATION_FIELDS,
  type EntitySpec,
  type ModelName,
  type ModuleId,
  type Row,
} from "@/lib/backup/registry";
import { originOf } from "@/lib/order-id";
import { replaceSharePicture, restoreSettings } from "@/lib/seo/backup";

export type RestoreMode = "merge" | "complete" | "selective" | "migrate";

/** Globally unique values already used anywhere in the database. */
export interface Occupied {
  ids: Partial<Record<ModelName, Set<string>>>;
  email: Set<string>;
  qrCodeToken: Set<string>;
  providerEventId: Set<string>;
  receiptNumber: Set<string>;
  riderCode: Set<string>;
  cardToken: Set<string>;
}

export interface PlanInput {
  incoming: BackupData;
  current: BackupData;
  restaurantId: string;
  mode: RestoreMode;
  modules: ReadonlySet<ModuleId>;
  /** The file was made by a different restaurant workspace. */
  foreign: boolean;
  confirmPaymentDestinations: boolean;
  keepContactDetails: boolean;
  occupied: Occupied;
  /** Destination URL for a backed-up image, or null when the file cannot be recovered. */
  resolveImage: (url: string) => string | null;
  now: Date;
  /** Records a complete restore is about to replace; finished work stays finished. */
  replaced?: BackupData;
}

export interface ModelSummary {
  model: ModelName;
  module: ModuleId;
  existing: number;
  backup: number;
  create: number;
  update: number;
  unchanged: number;
  conflicts: number;
  skipped: number;
}

export interface PlanStep {
  model: ModelName;
  create: Row[];
  update: Array<{ id: string; data: Row }>;
}

export interface RestorePlan {
  steps: PlanStep[];
  summary: ModelSummary[];
  conflicts: Array<{ model: ModelName; id: string; reason: string }>;
  warnings: string[];
  /** Modules pulled in because selected records depend on them. */
  requiredModules: ModuleId[];
}

interface Candidate {
  spec: EntitySpec;
  source: Row;
  row: Row;
  match: Row | null;
  wanted: "all" | "images" | "none";
}

export const PREVIOUS_OWNER_NAME = "Previous owner";
const PLACEHOLDER_DOMAIN = "restored.invalid";
const FINISHED_FIELDS = ["status", "completedAt", "resolvedAt", "actualDeliveryAt"];
const ACTIVE_BOOKINGS = ["WAITING", "CONFIRMED", "READY"];
const UNIQUE_FIELD: Partial<Record<ModelName, string>> = {
  KitchenStation: "code",
  CustomRole: "name",
  Table: "number",
  MenuCategory: "name",
  Order: "orderNumber",
  Customer: "email",
  DeliveryRider: "riderCode",
  Delivery: "deliveryCode",
  RiderSettlement: "number",
};

export const derivedId = (restaurantId: string, model: ModelName, sourceId: string) =>
  `r${sha256(`${restaurantId}:${model}:${sourceId}`).slice(0, 24)}`;

function canonical(value: unknown, type: string): string {
  if (value === null || value === undefined) return "null";
  if (type === "Decimal") return String(Number(value));
  if (type === "DateTime") return new Date(value as string).toISOString();
  return JSON.stringify(value, (_key, inner) =>
    inner && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
      : inner
  );
}

/** Rewrites every id found anywhere inside a JSON value. */
function remapDeep(value: unknown, ids: Map<string, string>): unknown {
  if (typeof value === "string") return ids.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => remapDeep(item, ids));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, remapDeep(v, ids)]));
  }
  return value;
}

function mapImages(spec: EntitySpec, row: Row, resolve: PlanInput["resolveImage"]) {
  for (const field of spec.imageFields ?? []) {
    if (typeof row[field] === "string") row[field] = resolve(row[field] as string);
  }
  if (spec.model === "Restaurant") row.alertThresholds = replaceSharePicture(row.alertThresholds, resolve);
  if (spec.model === "Restaurant" && Array.isArray(row.guestGuideImages)) {
    row.guestGuideImages = (row.guestGuideImages as Row[]).flatMap((image) => {
      const url = typeof image?.url === "string" ? resolve(image.url) : null;
      return url ? [{ ...image, url }] : [];
    });
  }
}

const imageFieldsOf = (spec: EntitySpec) =>
  spec.model === "Restaurant" ? [...spec.imageFields!, "guestGuideImages"] : (spec.imageFields ?? []);

/** Which model the id inside each kind of journal key belongs to. */
const SOURCE_MODEL: Record<string, ModelName> = {
  ORDER: "Order", PAYMENT: "Payment", REFUND: "Payment", STOCK: "StockMovement", SUPPLIER_PAYMENT: "SupplierPayment",
  SUPPLIER_OPENING: "Supplier", EXPENSE: "Expense", EXPENSE_PAYMENT: "ExpensePayment", DRAWER: "CashSession", REVERSAL: "JournalEntry",
  PAYMENT_REFUND: "PaymentRefund", RECOVERY_DISCOUNT: "ServiceRecovery",
  RIDER_CASH: "RiderCash", RIDER_EARNING: "RiderEarning", RIDER_PAYOUT: "RiderSettlement",
};

/** Points a journal entry at its source's new id, so a restore can never post it twice. */
function followSource(row: Row, ids: Map<string, string>) {
  const [type, id] = String(row.sourceKey).split(":");
  const next = ids.get(`${SOURCE_MODEL[type]}:${id}`);
  if (next) row.sourceKey = `${type}:${next}`;
  if (row.sourceId) row.sourceId = ids.get(`${SOURCE_MODEL[String(row.sourceType)] ?? SOURCE_MODEL[type]}:${row.sourceId}`) ?? row.sourceId;
  if (row.reversalOfId) row.reversalOfId = ids.get(`JournalEntry:${row.reversalOfId}`) ?? row.reversalOfId;
}

/** Pairs each backup record with its destination record and settles its destination id. */
function matchRecords(input: PlanInput, ids: Map<string, string>, warnings: string[]) {
  const candidates: Candidate[] = [];
  const moved = new Map<string, string>();

  for (const spec of ENTITIES) {
    const existing = input.current[spec.model] ?? [];
    const byId = new Map(existing.map((row) => [row.id as string, row]));
    const byKey = new Map<string, Row[]>();
    for (const row of existing) {
      const key = spec.naturalKey?.(row);
      if (key) byKey.set(key, [...(byKey.get(key) ?? []), row]);
    }
    const claimed = new Set<Row>();
    const hasRestaurantId = fieldsOf(spec.model).some((f) => f.name === "restaurantId");
    const required = new Set(fieldsOf(spec.model).filter((f) => f.isRequired).map((f) => f.name));
    let lostLinks = 0;

    // Originals first: a reversal needs the new id of the entry it undoes.
    const incoming = [...(input.incoming[spec.model] ?? [])].sort((a, b) => Number(!!a.reversalOfId) - Number(!!b.reversalOfId));
    for (const source of incoming) {
      const sourceId = source.id as string;
      const row: Row = { ...source };
      if (hasRestaurantId) row.restaurantId = input.restaurantId;

      let orphaned = false;
      for (const [field, target] of Object.entries(spec.refs ?? {})) {
        const parent = row[field];
        if (typeof parent !== "string") continue;
        // An id that is not part of this backup is never carried over: it could belong to another tenant.
        row[field] = ids.get(`${target}:${parent}`) ?? null;
        if (row[field] !== null) continue;
        if (required.has(field)) orphaned = true;
        else lostLinks += 1;
      }
      if (orphaned) continue;
      if (spec.model === "JournalEntry") followSource(row, ids);
      for (const field of spec.loose ?? []) {
        const value = row[field];
        if (typeof value === "string") row[field] = value.split(":").map((part) => moved.get(part) ?? part).join(":");
        else if (Array.isArray(value)) row[field] = value.map((id) => moved.get(id) ?? id);
      }

      const free = (row: Row | undefined) => (row && !claimed.has(row) ? row : undefined);
      const derived = (spec.model === "Order" ? originOf(sourceId) : "") + derivedId(input.restaurantId, spec.model, sourceId);
      const key = spec.naturalKey?.(row);
      const match =
        spec.model === "Restaurant"
          ? (existing[0] ?? null)
          : (free(byId.get(sourceId)) ??
            free(byId.get(derived)) ??
            (key ? byKey.get(key)?.find((other) => !claimed.has(other)) : undefined) ??
            null);
      if (match) claimed.add(match);

      const taken = input.occupied.ids[spec.model]?.has(sourceId) || byId.has(sourceId);
      row.id = (match?.id as string) ?? (taken ? derived : sourceId);
      ids.set(`${spec.model}:${sourceId}`, row.id as string);
      if (row.id !== sourceId) moved.set(sourceId, row.id as string);
      candidates.push({ spec, source, row, match, wanted: "none" });
    }
    if (lostLinks) warnings.push(`${spec.model}: ${lostLinks} optional link(s) could not be restored and were left empty.`);
  }
  return candidates;
}

/** Marks what to restore, pulling in missing parents of selected records. */
function selectRecords(input: PlanInput, candidates: Candidate[]) {
  const required = new Set<ModuleId>();
  const byDestination = new Map(candidates.map((c) => [`${c.spec.model}:${c.row.id}`, c]));

  for (const candidate of candidates) {
    const { spec } = candidate;
    if (input.mode !== "selective" || input.modules.has(spec.module)) candidate.wanted = "all";
    else if (input.modules.has("images") && spec.imageFields && candidate.match) candidate.wanted = "images";
  }
  // Children come after parents, so walking backwards resolves chains in one pass.
  for (const candidate of [...candidates].reverse()) {
    if (candidate.wanted !== "all") continue;
    for (const [field, target] of Object.entries(candidate.spec.refs ?? {})) {
      const parent = byDestination.get(`${target}:${candidate.row[field]}`);
      if (parent && !parent.match && parent.wanted !== "all") {
        parent.wanted = "all";
        required.add(parent.spec.module);
      }
    }
  }
  return [...required];
}

export function planRestore(input: PlanInput): RestorePlan {
  const warnings: string[] = [];
  const conflicts: RestorePlan["conflicts"] = [];
  const ids = new Map<string, string>();
  const candidates = matchRecords(input, ids, warnings);
  const requiredModules = selectRecords(input, candidates);
  // Lets JSON fields and loose id columns follow records that received a new id.
  const loose = new Map(
    [...ids].flatMap(([key, to]) => {
      const from = key.slice(key.indexOf(":") + 1);
      return from === to ? [] : [[from, to] as const];
    })
  );

  const pristine = !input.current.MenuItem?.length && !input.current.Order?.length;
  const withImages = input.mode !== "selective" || input.modules.has("images");
  const tookParent = new Set<string>();
  const notes = new Map<string, number>();
  const note = (message: string) => notes.set(message, (notes.get(message) ?? 0) + 1);

  const steps: PlanStep[] = [];
  const summary: ModelSummary[] = [];

  for (const spec of ENTITIES) {
    const fields = fieldsOf(spec.model);
    const existing = input.current[spec.model] ?? [];
    const uniqueField = UNIQUE_FIELD[spec.model];
    const usedValues = new Set(uniqueField ? existing.map((row) => row[uniqueField]).filter(Boolean) : []);
    const step: PlanStep = { model: spec.model, create: [], update: [] };
    const own = candidates.filter((c) => c.spec === spec);
    let unchanged = 0;
    let conflicted = 0;
    let skipped = (input.incoming[spec.model]?.length ?? 0) - own.length;

    for (const { row, match, wanted } of own) {
      if (wanted === "none" || (spec.model === "Restaurant" && !match)) {
        skipped += 1;
        continue;
      }
      for (const field of fields) {
        if (field.type === "Json" && row[field.name]) row[field.name] = remapDeep(row[field.name], loose);
      }
      for (const field of ["entityId", "changedBy", "cashierId", "submittedById"]) {
        if (typeof row[field] === "string") row[field] = loose.get(row[field] as string) ?? row[field];
      }
      if (withImages) mapImages(spec, row, input.resolveImage);
      else if (!match) for (const field of imageFieldsOf(spec)) row[field] = null;

      if (!match) {
        if (wanted === "images") continue;
        Object.assign(row, spec.restoreAs?.(row, input.replaced?.[spec.model]?.find((other) => other.id === row.id)));
        keepFinished(input, spec, row);
        prepareCreate(input, spec, row, usedValues, note, steps);
        if (uniqueField && row[uniqueField]) usedValues.add(row[uniqueField]);
        step.create.push(row);
        tookParent.add(`${spec.model}:${row.id}`);
        continue;
      }

      // Someone who belongs to another branch stays there, unchanged.
      if (spec.model === "User" && (match.restaurantId !== input.restaurantId || match.role === "OWNER" || match.role === "SUPER_ADMIN")) {
        unchanged += 1;
        continue;
      }
      if (spec.model === "Restaurant") row.alertThresholds = restoreSettings(row.alertThresholds, match.alertThresholds);
      const data = updateData(input, spec, fields, row, match, wanted, withImages, usedValues);
      if (!Object.keys(data).length) {
        unchanged += 1;
        continue;
      }
      const parentTaken = spec.follows ? tookParent.has(`${spec.refs![spec.follows]}:${row[spec.follows]}`) : false;
      if (wanted === "images" || parentTaken || backupWins(input, spec, row, match, pristine)) {
        if (row.updatedAt && wanted !== "images") data.updatedAt = row.updatedAt;
        step.update.push({ id: match.id as string, data });
        tookParent.add(`${spec.model}:${match.id}`);
      } else {
        conflicted += 1;
        conflicts.push({
          model: spec.model,
          id: match.id as string,
          reason: `Kept the current record; it differs in ${Object.keys(data).join(", ")}.`,
        });
      }
    }

    steps.push(step);
    summary.push({
      model: spec.model,
      module: spec.module,
      existing: input.replaced?.[spec.model]?.length || existing.length,
      backup: input.incoming[spec.model]?.length ?? 0,
      create: step.create.length,
      update: step.update.length,
      unchanged,
      conflicts: conflicted,
      skipped,
    });
  }

  for (const [message, count] of notes) warnings.push(`${message} (${count})`);
  return { steps, summary, conflicts, warnings, requiredModules };
}

function prepareCreate(
  input: PlanInput,
  spec: EntitySpec,
  row: Row,
  usedValues: Set<unknown>,
  note: (message: string) => void,
  steps: PlanStep[]
) {
  const suffix = derivedId(input.restaurantId, spec.model, row.id as string).slice(1, 5).toUpperCase();
  const uniqueField = UNIQUE_FIELD[spec.model];
  if (uniqueField && row[uniqueField] && usedValues.has(row[uniqueField])) {
    note(`${spec.model}: ${uniqueField} already used here, adjusted`);
    row[uniqueField] = spec.model === "Customer" ? null : `${row[uniqueField]}-${suffix}`;
  }

  if (spec.model === "User") {
    const wasOwner = row.role === "OWNER" || row.role === "SUPER_ADMIN";
    const email = String(row.email ?? "").toLowerCase();
    const usable = !wasOwner && email && !input.occupied.email.has(email);
    row.email = usable ? email : `staff-${String(row.id).slice(-12)}@${PLACEHOLDER_DOMAIN}`;
    row.isActive = false;
    if (wasOwner) {
      Object.assign(row, { name: PREVIOUS_OWNER_NAME, role: "MANAGER", phone: null, avatarUrl: null, assignedStationId: null, customRoleId: null, permissionOverrides: null });
    }
    note("Staff restored as inactive until you reinvite them");
  }
  if (spec.model === "Table" && input.occupied.qrCodeToken.has(row.qrCodeToken as string)) {
    row.qrCodeToken = randomBytes(12).toString("hex");
    note("Tables received new QR codes; reprint them");
  }
  if (spec.model === "Membership" && input.occupied.cardToken.has(row.cardToken as string)) {
    row.cardToken = randomBytes(16).toString("hex");
    note("Membership cards received new QR codes; saved pictures of old cards no longer work");
  }
  if (spec.model === "Payment" && input.occupied.providerEventId.has(row.providerEventId as string)) {
    row.providerEventId = null;
  }
  if (spec.model === "DigitalReceipt" && input.occupied.receiptNumber.has(row.receiptNumber as string)) {
    row.receiptNumber = `${row.receiptNumber}-M${suffix}`;
    note("Receipt numbers already used on this installation received a suffix");
  }
  if (spec.model === "DeliveryRider" && input.occupied.riderCode.has(row.riderCode as string)) {
    row.riderCode = `${row.riderCode}-${suffix}`;
    note("Rider portal codes were regenerated; share the new links");
  }
  if (spec.model === "TableBooking") prepareBooking(input, row, note, steps);
  if (spec.model === "Order" && !["COMPLETED", "CANCELLED"].includes(row.status as string)) {
    note("Orders still open at backup time will show on live screens");
  }
}

function keepFinished(input: PlanInput, spec: EntitySpec, row: Row) {
  if (!spec.terminal) return;
  const previous = input.replaced?.[spec.model]?.find((other) => other.id === row.id);
  if (previous && spec.terminal.includes(previous.status as string) && !spec.terminal.includes(row.status as string)) {
    for (const field of FINISHED_FIELDS) if (field in previous) row[field] = previous[field];
  }
}

/** An upcoming booking keeps its table only if that table exists and is free. */
function prepareBooking(input: PlanInput, row: Row, note: (message: string) => void, steps: PlanStep[]) {
  const at = row.reservedFor ? new Date(row.reservedFor as string).getTime() : 0;
  if (!row.tableNumber || at < input.now.getTime() || !ACTIVE_BOOKINGS.includes(row.status as string)) return;

  const tables = [...(input.current.Table ?? []), ...(steps.find((s) => s.model === "Table")?.create ?? [])];
  if (!tables.some((table) => table.number === row.tableNumber)) {
    row.tableNumber = null;
    note("Upcoming bookings lost a table that no longer exists");
    return;
  }
  const slotMs = Number(input.current.Restaurant?.[0]?.reservationSlotMinutes ?? 90) * 60_000;
  const clash = (input.current.TableBooking ?? []).some(
    (other) =>
      other.tableNumber === row.tableNumber &&
      ACTIVE_BOOKINGS.includes(other.status as string) &&
      other.reservedFor &&
      Math.abs(new Date(other.reservedFor as string).getTime() - at) < slotMs
  );
  if (clash) {
    Object.assign(row, { tableNumber: null, status: "WAITING" });
    note("Upcoming bookings clashed with a current one and were moved to waiting");
  }
}

/** The columns that differ and are allowed to change on an existing record. */
function updateData(
  input: PlanInput,
  spec: EntitySpec,
  fields: FieldInfo[],
  row: Row,
  match: Row,
  wanted: Candidate["wanted"],
  withImages: boolean,
  usedValues: Set<unknown>
): Row {
  const locked = new Set(["id", "restaurantId", "createdAt", "updatedAt"]);
  if (spec.model === "User") ["email", "role", "isActive", "customRoleId", "permissionOverrides"].forEach((f) => locked.add(f));
  if (spec.model === "Table") locked.add("qrCodeToken");
  if (spec.model === "Membership") ["number", "cardToken", "referralCode"].forEach((f) => locked.add(f));
  if (spec.model === "DeliveryRider") locked.add("riderCode");
  if (spec.model === "DigitalReceipt") locked.add("receiptNumber");
  if (spec.model === "Payment") locked.add("providerEventId");
  if (spec.model === "Restaurant") {
    if (input.foreign && !input.confirmPaymentDestinations) PAYMENT_DESTINATION_FIELDS.forEach((f) => locked.add(f));
    if (input.keepContactDetails) CONTACT_FIELDS.forEach((f) => locked.add(f));
  }
  if (spec.terminal?.includes(match.status as string) && !spec.terminal.includes(row.status as string)) {
    FINISHED_FIELDS.forEach((f) => locked.add(f));
  }

  const images = new Set(imageFieldsOf(spec));
  const data: Row = {};
  for (const field of fields) {
    const { name } = field;
    if (locked.has(name) || !(name in row)) continue;
    if (images.has(name) ? !withImages || (row[name] === null && match[name] !== null) : wanted === "images") continue;
    if (canonical(row[name], field.type) === canonical(match[name], field.type)) continue;
    if (name === UNIQUE_FIELD[spec.model] && usedValues.has(row[name])) continue;
    data[name] = row[name];
  }
  return data;
}

function backupWins(input: PlanInput, spec: EntitySpec, row: Row, match: Row, pristine: boolean) {
  if (input.mode === "complete") return true;
  if (spec.model === "Restaurant" || spec.model === "DeliverySettings") {
    if (input.mode === "migrate" || pristine) return true;
    if (!row.updatedAt) return true;
  }
  return Boolean(row.updatedAt && match.updatedAt && new Date(row.updatedAt as string) > new Date(match.updatedAt as string));
}
