import type { BackupDocument } from "@/lib/backup/archive";
import type { RestoreMode } from "@/lib/backup/plan";

export interface AccessRequest {
  role: string;
  restaurantId: string;
  document: BackupDocument;
  /** The file was encrypted and the caller supplied its password. */
  passwordProtected: boolean;
  mode: RestoreMode;
}

export interface Access {
  foreign: boolean;
  /** Why the restore is refused, or null when allowed. */
  refusal: string | null;
  needsAccountPassword: boolean;
}

/**
 * Who may restore what. A file alone never grants access: another workspace's
 * backup needs its backup password, this workspace's needs our signature.
 */
export function assessAccess({ role, restaurantId, document, passwordProtected, mode }: AccessRequest): Access {
  const foreign = document.manifest.restaurant.id !== restaurantId;
  const needsAccountPassword = foreign || mode === "complete";
  const refuse = (refusal: string): Access => ({ foreign, refusal, needsAccountPassword });

  if (role !== "OWNER") return refuse("Only the restaurant owner can restore backups.");
  if (foreign && document.legacy) {
    return refuse("Version 1.0 backups can only be restored into the workspace that made them.");
  }
  if (foreign && !passwordProtected) {
    return refuse(
      "This backup belongs to another restaurant. Only a password-protected copy can be moved to a different account."
    );
  }
  if (!foreign && !passwordProtected && !document.signed && !document.legacy) {
    return refuse("This file was changed or was not signed by this installation. Use a password-protected copy.");
  }
  return { foreign, refusal: null, needsAccountPassword };
}
