import type { PermissionKey } from "@/lib/rbac";

export interface ScreenProps {
  can: (permission: PermissionKey) => boolean;
  currency: string;
  /** Query string of the page, for deep links such as ?add=1. */
  params: Record<string, string>;
}
