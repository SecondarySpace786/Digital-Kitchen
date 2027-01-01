// Runs a Prisma command that may rewrite or erase data, but only on a database on this computer.
import { spawnSync } from "node:child_process";
import { isLocalUrl, main } from "./target";

main(async () => {
  const url = process.env.DATABASE_URL;
  if (!url || !isLocalUrl(url)) {
    throw new Error("This command is for a local test database only, and DATABASE_URL points somewhere else. Nothing was changed.\nTo update the live database, use pnpm db:deploy.");
  }
  const [command, ...args] = process.argv.slice(2);
  return spawnSync(process.execPath, [command, ...args], { stdio: "inherit" }).status ?? 1;
});
