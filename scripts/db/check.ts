// pnpm db:check   lists what the database lacks. Only reads. Fails when something is missing or different.
import { pendingUpdates } from "@/lib/database/compare";
import { findGaps, gapCount, printGaps, prismaDifference, readActual, readExpected } from "./schema";
import { connectTo, main } from "./target";

main(async () => {
  const { client, lines } = await connectTo();
  const expected = readExpected();
  const actual = await readActual(client);
  await client.end();
  const gaps = findGaps(expected, actual);
  const pending = pendingUpdates(expected, actual);
  console.log(lines.join("\n"));
  printGaps(gaps, process.argv.includes("--all") ? Infinity : undefined);
  console.log(`Updates    ${pending === null ? "not managed by Prisma Migrate yet" : pending.join(", ") || "all applied"}`);

  const other = gapCount(gaps) ? "" : prismaDifference();
  if (other) console.log(`Other differences Prisma sees, such as defaults:\n${other}`);
  const complete = !gapCount(gaps) && !other && pending?.length === 0;
  console.log(complete ? "Result     OK" : "Result     UPDATE NEEDED, see pnpm db:deploy");
  return complete ? 0 : 1;
});
