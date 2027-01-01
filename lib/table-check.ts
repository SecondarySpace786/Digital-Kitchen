import "server-only";
import type { Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { logError } from "@/lib/log";
import { prisma } from "@/lib/prisma";

const RETRY_MS = 60_000;

/** Tells whether the tables of a later database update exist yet, so the rest of the app works without them. */
export function tableCheck(tables: string[], script: string, code: string) {
  let ready = false;
  let checkedAt = 0;
  let checking: Promise<boolean> | null = null;

  const look = async (db: Prisma.TransactionClient = prisma) => {
    const model = tables[0][0].toLowerCase() + tables[0].slice(1);
    if (!(model in prisma)) return false;
    const [row] = await db.$queryRaw<{ found: boolean }[]>`
      SELECT bool_and(to_regclass(format('%I', name)) IS NOT NULL) AS found FROM unnest(${tables}::text[]) AS name`;
    return row.found;
  };

  /** Call before opening a transaction. */
  const isReady = async () => {
    if (ready || (!checking && Date.now() - checkedAt < RETRY_MS)) return ready;
    // Requests that arrive together wait for the same answer instead of assuming the tables are missing.
    checking ??= look()
      .then((found) => {
        ready = found;
        checkedAt = Date.now();
        return found;
      })
      .finally(() => { checking = null; });
    return checking;
  };

  return {
    isReady,
    /** The last known answer. It is "no" on a server that has not looked yet. */
    readyNow: () => ready,
    /** For code already inside a transaction that must not miss anything on a fresh server. */
    isReadyIn: async (tx: Prisma.TransactionClient) => (ready ||= await look(tx)),
    require: async () => {
      if (await isReady()) return;
      // Guests can see this answer, so the file name goes to the log only. Staff pages name it themselves.
      logError(code, new Error(`Tables are missing. Apply ${script} to the database.`));
      throw new AppError("This is not available right now. Please ask the restaurant.", 503, code);
    },
  };
}
