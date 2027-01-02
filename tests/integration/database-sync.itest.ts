/**
 * The database commands against real databases. Needs an empty or disposable local PostgreSQL:
 *   BACKUP_TEST_DATABASE_URL=postgres://…localhost…/any  (its server is used; new databases are made and removed)
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test, { after, before } from "node:test";
import { Client } from "pg";
import { isLocalUrl } from "@/scripts/db/target";

const given = process.env.BACKUP_TEST_DATABASE_URL;
if (!given || !isLocalUrl(given)) throw new Error("BACKUP_TEST_DATABASE_URL must be a local test database.");
const FOLDER = "prisma/migrations/20270102120000_add_phases_06_to_11";
const HUB_FOLDER = "prisma/migrations/20270103090000_add_local_hub";
const ORGANIZATION_FOLDER = "prisma/migrations/20270104090000_add_organizations";
const MARK = `dbsync_${process.pid}`;
const urlOf = (name: string) => Object.assign(new URL(given), { pathname: `/${name}`, search: "" }).toString();
const made: string[] = [];

async function ask(name: string, ...sql: string[]) {
  const client = new Client({ connectionString: urlOf(name) });
  await client.connect();
  try {
    let rows: Record<string, unknown>[] = [];
    for (const one of sql) rows = [await client.query(one)].flat().at(-1)!.rows;
    return rows;
  } finally {
    await client.end();
  }
}

async function database(label: string, from?: string) {
  const name = `${MARK}_${label}`;
  await ask("postgres", `CREATE DATABASE ${name}${from ? ` TEMPLATE ${from}` : ""}`);
  made.push(name);
  return name;
}

const command = (script: string, name: string, args: string[] = [], env = {}) =>
  new Promise<{ code: number | null; text: string }>((done) => {
    const child = spawn(process.execPath, [path.join("node_modules", "tsx", "dist", "cli.mjs"), "--conditions=react-server", `scripts/db/${script}.ts`, ...args], {
      env: { ...process.env, DATABASE_URL: urlOf(name), ...env },
    });
    let text = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => { text += part; });
    child.on("close", (code) => done({ code, text }));
  });
const apply = (name: string) => command("deploy", name, ["--confirm", `local/${name}`]);
const tables = async (name: string) => Number((await ask(name, "SELECT COUNT(*) AS n FROM pg_tables WHERE schemaname = 'public'"))[0].n);

let old = "";
before(async () => {
  old = await database("old");
  await ask(old, readFileSync("prisma/migrations/0_baseline/migration.sql", "utf8"),
    `INSERT INTO "Restaurant" (id, name, slug, "updatedAt") VALUES ('r1', 'Synthetic', 'synthetic', now())`,
    `INSERT INTO "Customer" (id, "restaurantId", name, "updatedAt") VALUES ('c1', 'r1', 'Zoë "Ω" \\ , (x)', now()), ('c2', 'r1', NULL, now())`);
});
after(async () => {
  for (const name of made) await ask("postgres", `DROP DATABASE ${name} WITH (FORCE)`);
});

test("an old database is updated once, completely, without touching its records", async () => {
  const name = await database("plain", old);
  const look = await command("deploy", name);
  assert.match(look.text, /Nothing was changed/);
  assert.equal(await tables(name), 62);
  assert.match((await command("deploy", name, ["--confirm", "local/other"])).text, /Nothing was changed/);
  const done = await apply(name);
  assert.equal(done.code, 0, done.text);
  assert.match(done.text, /Complete[\s\S]*Unchanged/);
  assert.match((await apply(name)).text, /Waiting {4}nothing/);
  const check = await command("check", name);
  assert.equal(check.code, 0, check.text);
});

test("an empty database is built completely", async () => {
  const name = await database("empty");
  const done = await apply(name);
  assert.equal(done.code, 0, done.text);
  assert.match(done.text, /Complete/);
});

test("a half-updated database is completed", async () => {
  const name = await database("half", old);
  await ask(name, readFileSync("prisma/phase06.sql", "utf8"), readFileSync("prisma/phase09_5.sql", "utf8"), readFileSync("prisma/phase11.sql", "utf8"));
  assert.match((await apply(name)).text, /Complete/);
});

test("a busy table stops the update, which leaves nothing behind and can be tried again", async () => {
  const name = await database("busy", old);
  const guest = new Client({ connectionString: urlOf(name) });
  await guest.connect();
  await guest.query(`BEGIN; LOCK TABLE "Order" IN ROW EXCLUSIVE MODE`);
  const stopped = await apply(name);
  await guest.query("ROLLBACK");
  await guest.end();
  assert.equal(stopped.code, 1);
  assert.match(stopped.text, /undone completely/);
  assert.equal(await tables(name), 63);
  assert.equal((await apply(name)).code, 0);
});

test("a database that lacks part of the baseline is refused", async () => {
  const name = await database("broken", old);
  await ask(name, `ALTER TABLE "Supplier" DROP COLUMN phone`);
  assert.match((await apply(name)).text, /Supplier\.phone[\s\S]*Nothing was changed/);
  assert.equal(await tables(name), 62);
});

test("the undo scripts remove only empty tables, the newest update first", async () => {
  const name = await database("undo", old);
  await apply(name);
  const undoOrganizations = readFileSync(`${ORGANIZATION_FOLDER}/rollback.sql`, "utf8");
  const whole = await tables(name);
  await ask(name, `INSERT INTO "OrganizationEvent" ("id", "organizationId", "kind", "action") SELECT 'e1', "id", 'BRANCH', 'Changed' FROM "Organization" LIMIT 1`);
  await assert.rejects(ask(name, undoOrganizations), /OrganizationEvent holds data/);
  await ask(name, `DELETE FROM "OrganizationEvent"`, undoOrganizations);
  assert.equal(await tables(name), whole - 17);
  const undoHub = readFileSync(`${HUB_FOLDER}/rollback.sql`, "utf8");
  await ask(name, `INSERT INTO "LocalHubSettings" ("restaurantId", "updatedAt") VALUES ('r1', now())`);
  await assert.rejects(ask(name, undoHub), /LocalHubSettings holds data/);
  const all = await tables(name);
  await ask(name, `DELETE FROM "LocalHubSettings"`, undoHub);
  assert.equal(await tables(name), all - 6);
  const undo = readFileSync(`${FOLDER}/rollback.sql`, "utf8");
  await ask(name, `INSERT INTO "ComplaintCategory" SELECT (jsonb_populate_record(NULL::"ComplaintCategory", '{"id":"k1","restaurantId":"r1","name":"Food","group":"Food","severity":"LOW","priority":"LOW","position":0,"sortOrder":0,"isActive":true,"createdAt":"2027-01-01","updatedAt":"2027-01-01"}')).*`);
  await assert.rejects(ask(name, undo), /ComplaintCategory holds data/);
  await ask(name, `DELETE FROM "ComplaintCategory"`, undo);
  assert.equal(await tables(name), 63);
  assert.equal(Number((await ask(name, `SELECT COUNT(*) AS n FROM "Customer"`))[0].n), 2);
  assert.equal((await apply(name)).code, 0);
});

test("commands that can erase data refuse any database that is not on this computer", async () => {
  const refused = await command("local-only", old, ["node_modules/prisma/build/index.js", "db", "push"], { DATABASE_URL: "postgres://user:secret-word@db.example.test/live" });
  assert.equal(refused.code, 1);
  assert.match(refused.text, /Nothing was changed/);
  assert.doesNotMatch(refused.text, /secret-word/);
});
