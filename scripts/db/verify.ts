// pnpm db:verify                          structure, records and totals
// pnpm db:verify --save before.json       also keeps the numbers
// pnpm db:verify --against before.json    lists every table and total that changed since
import { readFileSync, writeFileSync } from "node:fs";
import type { Client } from "pg";
import { allRows, changedFacts, readFacts, type Facts } from "./facts";
import { findGaps, gapCount, printGaps, readActual, readExpected, readOnly } from "./schema";
import { connectTo, main } from "./target";

const option = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);

const RULES: Record<string, string> = {
  "journal entries whose debits and credits differ": `SELECT 1 FROM "JournalLine" GROUP BY "entryId" HAVING SUM(debit) <> SUM(credit)`,
  "payments of another restaurant than their order": `SELECT 1 FROM "Payment" p JOIN "Order" o ON o.id = p."orderId" WHERE p."restaurantId" <> o."restaurantId"`,
  "batches with less than nothing left": `SELECT 1 FROM "IngredientBatch" WHERE remaining < 0`,
};

/** PostgreSQL trusts links that were made while rows already existed, so the rows are checked again here. */
async function orphans(client: Client) {
  const { rows } = await client.query(`SELECT conname AS name, conrelid::regclass AS child, confrelid::regclass AS parent,
    (SELECT quote_ident(attname) FROM pg_attribute WHERE attrelid = conrelid AND attnum = conkey[1]) AS "from", (SELECT quote_ident(attname) FROM pg_attribute WHERE attrelid = confrelid AND attnum = confkey[1]) AS "to"
    FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype = 'f'`);
  const broken: string[] = [];
  for (const link of rows) {
    const { rows: [{ count }] } = await client.query(`SELECT COUNT(*)::int AS count FROM ${link.child} c WHERE c.${link.from} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${link.parent} p WHERE p.${link.to} = c.${link.from})`);
    if (count) broken.push(`${link.name} (${count})`);
  }
  return { checked: rows.length, broken };
}

main(async () => {
  const { client, lines } = await connectTo();
  const gaps = findGaps(readExpected(), await readActual(client));
  const { facts, links, faults } = await readOnly(client, async () => {
    const faults: string[] = [];
    for (const [name, sql] of Object.entries(RULES)) {
      const { rowCount } = await client.query(sql);
      if (rowCount) faults.push(`${rowCount} ${name}`);
    }
    return { facts: await readFacts(client), links: await orphans(client), faults };
  });
  await client.end();

  console.log(lines.join("\n"));
  printGaps(gaps);
  console.log(`Links      ${links.checked} checked, ${links.broken.length ? `broken: ${links.broken.join(", ")}` : "every record they point to exists"}`);
  console.log(`Rules      ${faults.length ? faults.join("; ") : "ledger balanced, payments and stock consistent"}`);
  console.log(`Records    ${allRows(facts)} in ${Object.keys(facts.rows).length} tables`);
  for (const [name, total] of Object.entries(facts.totals)) console.log(`  ${name.padEnd(20)} ${total}`);

  const save = option("--save");
  if (save) writeFileSync(save, JSON.stringify(facts, null, 1));
  const against = option("--against");
  const changed = against ? changedFacts(JSON.parse(readFileSync(against, "utf8")) as Facts, facts) : [];
  if (against) console.log(changed.length ? `Changed since then:\n  ${changed.join("\n  ")}` : "Unchanged  every earlier record and total is identical");
  return gapCount(gaps) || links.broken.length || faults.length ? 1 : 0;
});
