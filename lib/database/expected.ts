import { createHash } from "node:crypto";

/** What a complete database contains. */
export interface ExpectedDatabase {
  /** Table name, then column name, then its type. */
  tables: Record<string, Record<string, string>>;
  /** Index or constraint name, then its table. */
  indexes: Record<string, string>;
  constraints: Record<string, string>;
  enums: Record<string, string[]>;
  /** Tables that announce their changes to open screens. */
  triggers: string[];
  /** Function name, then a fingerprint of its code. */
  functions: Record<string, string>;
  /** Updates this version of the app was built with, oldest first. */
  updates: string[];
}

export const REALTIME_TRIGGER = "tableos_realtime";

/** Spaces and line endings differ between computers and do not change what a function does. */
export const fingerprint = (code: string) => createHash("md5").update(code.replace(/\s+/g, " ").trim()).digest("hex");

/** Writes a type the way PostgreSQL reports it. */
const reported = (type: string) =>
  type.includes('"') ? type : type.toLowerCase().replace(/^decimal/, "numeric").replace(/^(timestamp\(\d\))/, "$1 without time zone");

/** Reads the full creation script that Prisma makes from the schema, and the real-time script. */
export function expectedDatabase(schemaSql: string, realtimeSql: string, updates: string[]): ExpectedDatabase {
  const expected: ExpectedDatabase = { tables: {}, indexes: {}, constraints: {}, enums: {}, triggers: [], functions: {}, updates };
  for (const [, table, body] of schemaSql.matchAll(/^CREATE TABLE "(\w+)" \(([\s\S]*?)^\);/gm)) {
    expected.tables[table] = Object.fromEntries(
      [...body.matchAll(/^ {4}"(\w+)" ((?:"\w+"|DOUBLE PRECISION|\w+)(?:\([\d,]+\))?(?:\[\])?)(.*)$/gm)].map(([, column, type, rest]) => [
        column,
        reported(type) + (rest.includes("NOT NULL") ? " not null" : ""),
      ]),
    );
    for (const [, name] of body.matchAll(/^ {4}CONSTRAINT "(\w+)"/gm)) expected.constraints[name] = table;
  }
  for (const [, name, table] of schemaSql.matchAll(/^CREATE (?:UNIQUE )?INDEX "(\w+)" ON "(\w+)"/gm)) expected.indexes[name] = table;
  for (const [, table, name] of schemaSql.matchAll(/^ALTER TABLE "(\w+)" ADD CONSTRAINT "(\w+)"/gm)) expected.constraints[name] = table;
  for (const [, name, values] of schemaSql.matchAll(/^CREATE TYPE "(\w+)" AS ENUM \((.*)\);/gm)) expected.enums[name] = [...values.matchAll(/'([^']*)'/g)].map(([, value]) => value);

  if (!Object.keys(expected.tables).length) throw new Error("No tables were found in the schema script, so nothing can be compared.");

  const [, list = ""] = /ARRAY ARRAY\[([\s\S]*?)\] LOOP/.exec(realtimeSql) ?? [];
  expected.triggers = [...list.matchAll(/'(\w+)'/g)].map(([, table]) => table);
  for (const [, name, code] of realtimeSql.matchAll(/FUNCTION (\w+)\(\)[^$]*\$\$([\s\S]*?)\$\$/g)) expected.functions[name] = fingerprint(code);
  return expected;
}
