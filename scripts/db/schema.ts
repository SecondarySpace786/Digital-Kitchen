import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Client } from "pg";
import { readDatabase } from "@/lib/database/catalog";
import { findGaps, gapCount, type DatabaseGaps } from "@/lib/database/compare";
import { expectedDatabase } from "@/lib/database/expected";

export const MIGRATIONS = "prisma/migrations";
export const BASELINE = "0_baseline";

export const prismaCli = (args: string[], stdio: "pipe" | "inherit" = "pipe") =>
  execFileSync(process.execPath, [path.join("node_modules", "prisma", "build", "index.js"), ...args], { encoding: "utf8", stdio: stdio === "pipe" ? ["ignore", "pipe", "pipe"] : "inherit", maxBuffer: 64 * 1024 * 1024 });

export const updateNames = () => readdirSync(MIGRATIONS, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();

/** Worked out from the schema and the real-time script, without a database. */
export const readExpected = () =>
  expectedDatabase(
    prismaCli(["migrate", "diff", "--from-empty", "--to-schema-datamodel", "prisma/schema.prisma", "--script"]).replace(/\r\n/g, "\n"),
    readFileSync("prisma/realtime.sql", "utf8").replace(/\r\n/g, "\n"),
    updateNames(),
  );

/** What Prisma would still change, as SQL. Empty when nothing. It compares details such as defaults that the lists above leave out. */
export const prismaDifference = () =>
  prismaCli(["migrate", "diff", "--from-schema-datasource", "prisma/schema.prisma", "--to-schema-datamodel", "prisma/schema.prisma", "--script"])
    .split(/\r?\n/).filter((line) => line.trim() && !line.startsWith("-- This is an empty migration")).join("\n");

/** Reads inside a read-only transaction, so a check can never change anything. */
export async function readOnly<T>(client: Client, work: () => Promise<T>) {
  await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    return await work();
  } finally {
    await client.query("ROLLBACK");
  }
}

export const readActual = (client: Client) => readOnly(client, () => readDatabase(async (sql) => (await client.query(sql)).rows));

const NAMES: Record<keyof DatabaseGaps, string> = {
  tables: "Missing tables", columns: "Missing columns", different: "Different types", indexes: "Missing indexes",
  constraints: "Missing links and keys", triggers: "Missing real-time triggers", functions: "Missing or old functions", broken: "Unusable indexes or links",
};

export function printGaps(gaps: DatabaseGaps, limit = 12) {
  if (!gapCount(gaps)) return console.log("Complete   every table, column, index, link, trigger and function is there");
  for (const [kind, list] of Object.entries(gaps) as [keyof DatabaseGaps, string[]][]) {
    if (list.length) console.log(`${NAMES[kind]}: ${list.length}\n  ${list.slice(0, limit).join(", ")}${list.length > limit ? `, and ${list.length - limit} more` : ""}`);
  }
}

export { findGaps, gapCount };
