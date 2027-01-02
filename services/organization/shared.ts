import "server-only";
import { Prisma } from "@prisma/client";
import { cxReadyNow } from "@/services/cx/ready";
import { raiseAlerts } from "@/services/cx/alert.service";

type Db = Prisma.TransactionClient;

const NUMBERED = { StockTransfer: "TRF", PurchaseRequest: "PRQ", BranchFundsTransfer: "FND" } as const;

/** Next number of a document. The organization must be locked. */
export async function nextNumber(tx: Db, table: keyof typeof NUMBERED, organizationId: string) {
  const prefix = NUMBERED[table];
  const [row] = await tx.$queryRaw<{ last: number | null }[]>`
    SELECT MAX(substring("number" FROM ${prefix.length + 2}::int)::int) AS last FROM ${Prisma.raw(`"${table}"`)} WHERE "organizationId" = ${organizationId}`;
  return `${prefix}-${String((row?.last ?? 0) + 1).padStart(5, "0")}`;
}

/** Tells the managers of a branch about something another branch did. */
export async function tellBranch(db: Db, branchId: string, alert: { key: string; title: string; message: string; href: string; severity?: "urgent" | "warning" | "success" }) {
  if (cxReadyNow()) await raiseAlerts(branchId, [{ ...alert, audience: ["OWNER", "MANAGEMENT"] }], db);
}

export interface Entry { restaurantId: string; counterpartId: string; kind: "STOCK_OUT" | "STOCK_IN" | "STOCK_LOSS" | "MONEY_OUT" | "MONEY_IN" | "MONEY_LOSS"; key: string; value: number; accountCode?: string }

/** The value one branch gave to or got from another. The books post each entry once. */
export const recordEntries = (tx: Db, document: { organizationId: string; id: string; number: string }, by: string, entries: Entry[]) =>
  tx.branchEntry.createMany({
    data: entries.filter((e) => e.value !== 0).map((e) => ({ ...e, organizationId: document.organizationId, refId: document.id, refNumber: document.number, createdBy: by })),
  });
