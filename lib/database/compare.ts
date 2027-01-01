import type { ActualDatabase } from "./catalog";
import type { ExpectedDatabase } from "./expected";

export interface DatabaseGaps {
  tables: string[];
  columns: string[];
  /** Columns or choices that exist with another type than the app expects. */
  different: string[];
  indexes: string[];
  constraints: string[];
  triggers: string[];
  functions: string[];
  /** Exists, but PostgreSQL has marked it as not usable. */
  broken: string[];
}

const missingFrom = (wanted: string[], present: Iterable<string>) => {
  const have = new Set(present);
  return wanted.filter((name) => !have.has(name));
};

/** Lists what the app needs and the database lacks. Extra things in the database are not a fault. */
export function findGaps(expected: ExpectedDatabase, actual: ActualDatabase): DatabaseGaps {
  const types = new Map(actual.columns.map((c) => [`${c.table}.${c.column}`, c.type]));
  const tables = missingFrom(Object.keys(expected.tables), actual.columns.map((c) => c.table));
  const wanted = Object.entries(expected.tables).filter(([table]) => !tables.includes(table))
    .flatMap(([table, columns]) => Object.entries(columns).map(([column, type]) => [`${table}.${column}`, type]));
  const choices = new Map(actual.enums.map((e) => [e.name, e.values]));
  const code = new Map(actual.functions.map((f) => [f.name, f.code]));
  return {
    tables,
    columns: wanted.filter(([name]) => !types.has(name)).map(([name]) => name),
    different: [
      ...wanted.filter(([name, type]) => types.has(name) && types.get(name) !== type).map(([name, type]) => `${name}: ${types.get(name)}, expected ${type}`),
      ...Object.entries(expected.enums).filter(([name, values]) => missingFrom(values, choices.get(name) ?? []).length).map(([name, values]) => `${name}: lacks ${missingFrom(values, choices.get(name) ?? []).join(", ")}`),
    ],
    indexes: missingFrom(Object.keys(expected.indexes), actual.indexes.map((i) => i.name)),
    constraints: missingFrom(Object.keys(expected.constraints), actual.constraints.map((c) => c.name)),
    triggers: missingFrom(expected.triggers, actual.triggers.filter((t) => t.enabled).map((t) => t.table)),
    functions: Object.entries(expected.functions).filter(([name, mark]) => code.get(name) !== mark).map(([name]) => `${name}${code.has(name) ? " (older version)" : ""}`),
    broken: [...actual.indexes, ...actual.constraints].filter((item) => !item.valid).map((item) => item.name),
  };
}

export const gapCount = (gaps: DatabaseGaps) => Object.values(gaps).reduce((sum, list) => sum + list.length, 0);

/** Updates this version brings that the database has not recorded. Null when it keeps no record. */
export const pendingUpdates = (expected: ExpectedDatabase, actual: ActualDatabase) =>
  actual.updates && missingFrom(expected.updates, actual.updates.filter((u) => u.done).map((u) => u.name));
