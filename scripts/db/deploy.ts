// pnpm db:deploy                                            shows what would be done; changes nothing
// pnpm db:deploy --confirm <target> --backup <Neon branch>   applies the waiting updates to exactly that database
import { readFileSync } from "node:fs";
import type { ActualDatabase } from "@/lib/database/catalog";
import { pendingUpdates } from "@/lib/database/compare";
import { expectedDatabase } from "@/lib/database/expected";
import { changedFacts, readFacts } from "./facts";
import { BASELINE, findGaps, gapCount, MIGRATIONS, printGaps, prismaCli, readActual, readExpected, readOnly } from "./schema";
import { connectTo, main } from "./target";

const option = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);

/** An existing database may only be marked as being at the baseline when it really holds all of it. */
function assertBaseline(actual: ActualDatabase) {
  const gaps = findGaps(expectedDatabase(readFileSync(`${MIGRATIONS}/${BASELINE}/migration.sql`, "utf8").replace(/\r\n/g, "\n"), "", []), actual);
  if (!gapCount(gaps)) return;
  printGaps(gaps);
  throw new Error("This database lacks parts of the baseline, so it cannot be updated automatically. Nothing was changed.");
}

main(async () => {
  const { client, id, lines, isLocal } = await connectTo();
  const expected = readExpected();
  const before = await readActual(client);
  const isNew = before.columns.length === 0;
  const waiting = pendingUpdates(expected, before) ?? expected.updates.filter((name) => isNew || name !== BASELINE);
  console.log([...lines, `Waiting    ${waiting.join(", ") || "nothing"}`].join("\n"));
  if (before.updates === null && !isNew) assertBaseline(before);
  if (!waiting.length) {
    printGaps(findGaps(expected, before));
    return gapCount(findGaps(expected, before)) ? 1 : 0;
  }

  const confirmed = option("--confirm");
  const backup = option("--backup");
  if (!confirmed) return console.log(`\nNothing was changed. To apply this, run:\n  pnpm db:deploy --confirm ${id}${isLocal ? "" : " --backup <name of your Neon backup branch>"}`);
  if (confirmed !== id) throw new Error(`--confirm names "${confirmed}", but DATABASE_URL points to "${id}". Nothing was changed.`);
  if (!isLocal && !backup) throw new Error("Make a backup branch in Neon first and name it with --backup. Nothing was changed.");
  if (backup) console.log(`Backup     branch ${backup}, as you stated`);

  const facts = isNew ? null : await readOnly(client, () => readFacts(client));
  // Prisma holds a lock for the whole update, which a pooled address cannot keep.
  process.env.DATABASE_URL = process.env.DATABASE_URL!.replace("-pooler.", ".");
  if (before.updates === null && !isNew) prismaCli(["migrate", "resolve", "--applied", BASELINE]);
  const started = Date.now();
  try {
    prismaCli(["migrate", "deploy"], "inherit");
  } catch {
    // Each update is one transaction, so a failed one left nothing behind and may be tried again.
    const failed = (await readActual(client)).updates?.filter((u) => !u.done) ?? [];
    for (const { name } of failed) prismaCli(["migrate", "resolve", "--rolled-back", name]);
    throw new Error("The update did not go through and was undone completely. Try again at a quieter moment.");
  }
  console.log(`Applied    in ${((Date.now() - started) / 1000).toFixed(1)} seconds`);

  const gaps = findGaps(expected, await readActual(client));
  printGaps(gaps);
  if (facts) {
    const changed = changedFacts(facts, await readOnly(client, () => readFacts(client)));
    console.log(changed.length ? `Changed while this ran (orders and sign-ins do this):\n  ${changed.join("\n  ")}` : "Unchanged  every earlier record and total is identical");
  }
  await client.end();
  return gapCount(gaps) ? 1 : 0;
});
