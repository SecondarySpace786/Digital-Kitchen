import { createHash } from "node:crypto";
import type { TenantSession } from "@/types";

/** Changes exactly when something a workspace is drawn from changes for this person: role, permissions, assignments or names. */
export function accessKey(session: TenantSession) {
  const { role, permissions, scope, assignedZone, assignedStationId, zones, stationIds, riderCode, mustChangeCredential, previewLabel, userId, name, restaurantId, restaurantName, org, readOnly, organizationName, branchKind } = session;
  const facts = [role, Object.entries(permissions).sort(([a], [b]) => a.localeCompare(b)), scope, assignedZone, assignedStationId, zones, stationIds, riderCode, mustChangeCredential ?? false, previewLabel ?? "", userId, name, restaurantId, restaurantName, [...(org ?? [])].sort(), readOnly ?? false, organizationName ?? "", branchKind ?? ""];
  return createHash("sha256").update(JSON.stringify(facts)).digest("hex").slice(0, 24);
}
