import { canManageStaff } from "@/lib/access";
import { isRestoredEmail } from "@/lib/employee";
import type { StaffMember } from "@/services/staff.service";

export function accountStatus(member: StaffMember) {
  if (!member.isActive) return { key: "inactive", label: "Inactive", variant: "danger" } as const;
  if (!member.hasPin && !member.hasPassword) return { key: "pending", label: "Pending activation", variant: "warning" } as const;
  return { key: "active", label: "Active", variant: "success" } as const;
}

export const isRestored = (member: StaffMember) => isRestoredEmail(member.email);

export function assignmentSummary(member: StaffMember): string {
  const parts = [
    member.assignedTables.length && `Tables ${member.assignedTables.map((t) => t.number).join(", ")}`,
    member.workProfile.zones.join(", "),
    member.role === "KITCHEN" && member.assignedStation?.name,
    member.workProfile.stationIds.length > 1 && `+${member.workProfile.stationIds.length - 1} station(s)`,
    member.workProfile.riderCode && `Rider ${member.workProfile.riderCode}`,
  ];
  return parts.filter(Boolean).join(" · ") || "None";
}

export function mayManage(actor: { id: string; isOwner: boolean }, member: StaffMember) {
  if (actor.isOwner) return true;
  const elevated = !!member.customRoleId || !!member.permissionOverrides;
  return !elevated && canManageStaff("MANAGER", member.role);
}
