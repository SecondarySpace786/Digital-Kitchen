import type { HubOperation } from "@/lib/local-hub/cloud-protocol";
import type { OperationRow } from "./engine";

/** What one waiting entry says, or null when it cannot be read. One bad entry must not hold the others up. */
export function readEntry(row: Pick<OperationRow, "data">): HubOperation | null {
  try {
    const entry = JSON.parse(row.data) as HubOperation | null;
    return entry?.kind && (entry.kind !== "sale" || Array.isArray(entry.operation?.sale?.orderIds)) ? entry : null;
  } catch { return null; }
}
