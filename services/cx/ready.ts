import "server-only";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

const RETRY_MS = 60_000;
let ready = false;
let checkedAt = 0;
let checking: Promise<boolean> | null = null;

async function lookForTables() {
  if (!("complaint" in prisma)) return false;
  const [row] = await prisma.$queryRaw<{ found: boolean }[]>`
    SELECT to_regclass('"Complaint"') IS NOT NULL AND to_regclass('"StaffAlert"') IS NOT NULL AS found`;
  return row.found;
}

/** False until prisma/phase06.sql is applied. Call before opening a transaction. */
export async function cxReady(): Promise<boolean> {
  if (ready || (!checking && Date.now() - checkedAt < RETRY_MS)) return ready;
  // Requests that arrive together wait for the same answer instead of assuming the tables are missing.
  checking ??= lookForTables()
    .then((found) => {
      ready = found;
      checkedAt = Date.now();
      return found;
    })
    .finally(() => { checking = null; });
  return checking;
}

/** The last known answer, for code already inside a transaction. */
export const cxReadyNow = () => ready;

export async function requireCx() {
  if (await cxReady()) return;
  throw new AppError(
    "This feature needs a database update (prisma/phase06.sql). Ask the owner to apply it.",
    503,
    "CX_SETUP_NEEDED",
  );
}
