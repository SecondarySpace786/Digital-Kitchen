import type { UserRole } from "@prisma/client";
import type { DataVisibilityScope, PermissionMap } from "@/lib/rbac";

export interface TeamMember {
  id: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  customRoleId: string | null;
  permissionOverrides: PermissionMap | null;
  employeeCode: string | null;
  assignedStationId: string | null;
  workProfile: { riderCode: string | null };
}

export interface TeamRole {
  id: string;
  name: string;
  baseRole: UserRole;
  scope: DataVisibilityScope;
  permissions: PermissionMap;
}

export interface TeamOptions {
  tables: { id: string; number: string; zone: string; assignedWaiterId: string | null; assignedWaiterName: string | null }[];
  stations: { id: string; name: string }[];
  riders: { riderCode: string; name: string }[];
  roles: TeamRole[];
  nextEmployeeId: string;
}
