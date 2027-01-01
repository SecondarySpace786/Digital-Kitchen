import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import type { ActualDatabase } from "@/lib/database/catalog";
import { findGaps, gapCount, pendingUpdates } from "@/lib/database/compare";
import { expectedDatabase, fingerprint, type ExpectedDatabase } from "@/lib/database/expected";
import { readExpected } from "@/scripts/db/schema";

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const SYNC = "prisma/migrations/20270102120000_add_phases_06_to_11";

const SCHEMA = `CREATE TYPE "Kind" AS ENUM ('A', 'B');

CREATE TABLE "Dish" (
    "id" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "kinds" "Kind"[],
    "madeAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dish_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Dish_madeAt_idx" ON "Dish"("madeAt");

ALTER TABLE "Dish" ADD CONSTRAINT "Dish_id_fkey" FOREIGN KEY ("id") REFERENCES "Dish"("id");
`;
const SIGNALS = `CREATE OR REPLACE FUNCTION tell() RETURNS trigger AS $$ BEGIN
  RETURN NULL; END; $$ LANGUAGE plpgsql;
FOREACH t IN ARRAY ARRAY['Dish'] LOOP`;
const expected = expectedDatabase(SCHEMA, SIGNALS, ["0_start", "1_more"]);

const complete = (wanted: ExpectedDatabase): ActualDatabase => ({
  columns: Object.entries(wanted.tables).flatMap(([table, columns]) => Object.entries(columns).map(([column, type]) => ({ table, column, type }))),
  indexes: Object.keys(wanted.indexes).map((name) => ({ name, valid: true })),
  constraints: Object.keys(wanted.constraints).map((name) => ({ name, valid: true })),
  enums: Object.entries(wanted.enums).map(([name, values]) => ({ name, values })),
  triggers: wanted.triggers.map((table) => ({ table, enabled: true })),
  functions: Object.entries(wanted.functions).map(([name, code]) => ({ name, code })),
  updates: wanted.updates.map((name) => ({ name, done: true })),
});

test("the schema script is read the way PostgreSQL reports it", () => {
  assert.deepEqual(expected.tables.Dish, { id: "text not null", price: "numeric(10,2) not null", kinds: '"Kind"[]', madeAt: "timestamp(3) without time zone not null" });
  assert.deepEqual(Object.keys(expected.constraints), ["Dish_pkey", "Dish_id_fkey"]);
  assert.deepEqual(expected.triggers, ["Dish"]);
  assert.throws(() => expectedDatabase("", "", []), /No tables/);
});

test("a complete database has no gaps, and extra things are not a fault", () => {
  const actual = complete(expected);
  actual.columns.push({ table: "Extra", column: "id", type: "text" });
  assert.equal(gapCount(findGaps(expected, actual)), 0);
});

test("every kind of missing part is found", () => {
  const without = (change: (actual: ActualDatabase) => void) => {
    const actual = complete(expected);
    change(actual);
    return findGaps(expected, actual);
  };
  assert.deepEqual(without((a) => { a.columns = []; }).tables, ["Dish"]);
  assert.deepEqual(without((a) => { a.columns.pop(); }).columns, ["Dish.madeAt"]);
  assert.deepEqual(without((a) => { a.columns[1].type = "integer not null"; }).different, ["Dish.price: integer not null, expected numeric(10,2) not null"]);
  assert.deepEqual(without((a) => { a.enums[0].values = ["A"]; }).different, ["Kind: lacks B"]);
  assert.deepEqual(without((a) => { a.indexes = []; }).indexes, ["Dish_madeAt_idx"]);
  assert.deepEqual(without((a) => { a.constraints.pop(); }).constraints, ["Dish_id_fkey"]);
  assert.deepEqual(without((a) => { a.triggers[0].enabled = false; }).triggers, ["Dish"]);
  assert.deepEqual(without((a) => { a.functions[0].code = "old"; }).functions, ["tell (older version)"]);
  assert.deepEqual(without((a) => { a.indexes[0].valid = false; }).broken, ["Dish_madeAt_idx"]);
});

test("waiting updates are named, and an unfinished one still counts as waiting", () => {
  const actual = complete(expected);
  assert.deepEqual(pendingUpdates(expected, actual), []);
  actual.updates![1].done = false;
  assert.deepEqual(pendingUpdates(expected, actual), ["1_more"]);
  assert.equal(pendingUpdates(expected, { ...actual, updates: null }), null);
});

test("line endings do not make a function look different", () => {
  assert.equal(fingerprint("BEGIN\r\n  RETURN 1;\r\nEND;"), fingerprint("BEGIN\n RETURN 1;\nEND;"));
});

test("real-time triggers are only asked for on tables that exist", () => {
  const { triggers, tables } = readExpected();
  assert.deepEqual(triggers.filter((table) => !tables[table]), []);
  assert.equal(new Set(triggers).size, triggers.length);
});

test("the catch-up migration only adds, and can run again", () => {
  const sql = read(`${SYNC}/migration.sql`);
  assert.deepEqual(sql.match(/^\s*(DROP|DELETE|TRUNCATE|UPDATE|ALTER)\b.*/gim), null);
  assert.deepEqual(sql.match(/^CREATE (?!TABLE IF NOT EXISTS|INDEX IF NOT EXISTS|UNIQUE INDEX IF NOT EXISTS|OR REPLACE).*/gm), null);
  const added = [...sql.matchAll(/^CREATE TABLE IF NOT EXISTS "(\w+)"/gm)].map(([, name]) => name);
  const undo = read(`${SYNC}/rollback.sql`);
  assert.deepEqual(added.filter((name) => !undo.includes(`'${name}'`)), []);
});

test("no message points to the old hand-run scripts", () => {
  const files = ["app", "components", "features", "lib", "services"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file)).map((file) => path.join(folder, file)));
  assert.deepEqual(files.filter((file) => /(phase\d\d\w*|navigation_favourites)\.sql/.test(read(file))), []);
});

test("commands that can rewrite or erase data are guarded", () => {
  const { scripts } = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  for (const name of ["db:push", "db:migrate", "db:seed"]) assert.match(scripts[name], /local-only\.ts/, name);
  assert.doesNotMatch(Object.values(scripts).join("\n"), /migrate reset|accept-data-loss|force-reset/);
});
