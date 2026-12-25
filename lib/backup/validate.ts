import { LIMITS, type BackupData, type BackupDocument } from "@/lib/backup/archive";
import { fieldsOf, rowSchema } from "@/lib/backup/fields";
import { ENTITIES, type ModelName, type Row } from "@/lib/backup/registry";
import { AppError } from "@/lib/errors";

const MAX_ISSUES = 50;

/**
 * Checks every row against the schema and every required relationship.
 * Returns cleaned rows; any error must block the restore.
 */
export function validateDocument(document: BackupDocument) {
  const errors: string[] = [];
  const data: BackupData = {};
  const known = new Set<string>(ENTITIES.map((spec) => spec.model));
  const unknown = Object.keys(document.data).filter((model) => !known.has(model));
  if (unknown.length) errors.push(`Unknown record types: ${unknown.join(", ")}`);

  let total = 0;
  for (const spec of ENTITIES) {
    const rows = document.data[spec.model] ?? [];
    if (!Array.isArray(rows)) {
      errors.push(`${spec.model} is not a list.`);
      continue;
    }
    total += rows.length;
    if (total > LIMITS.rows) {
      throw new AppError("The backup holds too many records.", 400, "BACKUP_TOO_LARGE");
    }

    const expected = document.manifest.counts[spec.model] ?? 0;
    if (rows.length !== expected) {
      errors.push(`${spec.model}: the manifest lists ${expected} records but the file has ${rows.length}.`);
    }

    const seen = new Set<unknown>();
    data[spec.model] = rows.flatMap((row, index) => {
      const parsed = parseRow(spec.model, row, document.legacy);
      if (!parsed.success) {
        errors.push(`${spec.model} #${index + 1}: invalid ${parsed.error.issues[0].path.join(".")}`);
        return [];
      }
      const clean = parsed.data as Row;
      if (seen.has(clean.id)) errors.push(`${spec.model}: duplicate id in backup.`);
      seen.add(clean.id);
      return [clean];
    });
  }

  for (const spec of ENTITIES) {
    const required = new Set(fieldsOf(spec.model).filter((f) => f.isRequired).map((f) => f.name));
    for (const [field, target] of Object.entries(spec.refs ?? {})) {
      if (!required.has(field)) continue;
      const parents = new Set((data[target] ?? []).map((row) => row.id));
      const orphans = (data[spec.model] ?? []).filter((row) => !parents.has(row[field])).length;
      if (orphans) errors.push(`${spec.model}: ${orphans} record(s) point to a missing ${target}.`);
    }
  }

  return { data, errors: errors.slice(0, MAX_ISSUES) };
}

function parseRow(model: ModelName, row: Row, legacy: boolean) {
  // Version 1.0 exported only part of the restaurant record, which is never created from a backup.
  const partial = model === "Restaurant" && legacy;
  const schema = rowSchema(model);
  return partial && "partial" in schema
    ? (schema as unknown as { partial: () => typeof schema }).partial().safeParse(row)
    : schema.safeParse(row);
}
