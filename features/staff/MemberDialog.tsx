"use client";

import React from "react";
import { Activity, KeyRound, LogOut, Mail, Pencil, ShieldCheck, Table2, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { contactEmail, describeSchedule } from "@/lib/employee";
import { ROLE_LABELS } from "@/lib/rbac";
import { formatRelativeTime } from "@/lib/utils";
import type { StaffMember } from "@/services/staff.service";
import { accountStatus, assignmentSummary } from "./member";

export type MemberAction =
  | "edit"
  | "permissions"
  | "assignments"
  | "reset-pin"
  | "reset-password"
  | "activate"
  | "invite"
  | "activity"
  | "revoke-sessions"
  | "deactivate"
  | "reactivate";

/** An employee's profile with everything that can be done to the account. */
export function MemberDialog({
  member,
  canManage,
  isSelf,
  onAction,
  onClose,
}: {
  member: StaffMember;
  canManage: boolean;
  isSelf: boolean;
  onAction: (action: MemberAction) => void;
  onClose: () => void;
}) {
  const status = accountStatus(member);
  const rows = [
    ["Employee ID", member.employeeCode ?? "Assigned on first edit"],
    ["Role", ROLE_LABELS[member.role]],
    ["Account", status.label],
    ["Email", contactEmail(member.email) || "None"],
    ["Phone", member.phone || "None"],
    ["Address", member.address || "None"],
    ["Joined", member.joinedAt?.slice(0, 10) ?? "Not set"],
    ["Assignment", assignmentSummary(member)],
    ["Shift", describeSchedule(member.workProfile.schedule)],
    ["Sign-in methods", [member.hasPin && "PIN", member.hasPassword && "Password"].filter(Boolean).join(", ") || "None yet"],
    ["Last login", member.lastLoginAt ? formatRelativeTime(member.lastLoginAt) : "Never"],
  ];
  const action = (id: MemberAction, label: string, Icon: typeof Pencil, show = true, danger = false) =>
    show && (
      <Button size="sm" variant="outline" className={danger ? "text-rose-600" : undefined} leftIcon={<Icon className="h-3.5 w-3.5" />} onClick={() => onAction(id)}>
        {label}
      </Button>
    );
  const owner = member.role === "OWNER";

  return (
    <Modal open size="lg" onClose={onClose} title={member.name} description="Employee profile">
      <dl className="space-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 border-b border-zinc-100 py-1">
            <dt className="text-zinc-500">{label}</dt>
            <dd className="text-right font-medium text-zinc-900">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        {canManage && (
          <>
            {action("activate", "Activate account", UserCheck, !member.isActive && !member.hasPin && !member.hasPassword)}
            {action("edit", "Edit employee", Pencil)}
            {action("permissions", "Permissions", ShieldCheck, !owner)}
            {action("assignments", "Assignments", Table2, !owner)}
            {action("reset-pin", "Reset PIN", KeyRound)}
            {action("reset-password", "Reset password", KeyRound)}
            {action("invite", "Send invitation", Mail, member.isActive && !!contactEmail(member.email))}
          </>
        )}
        {action("activity", "Attendance and activity", Activity)}
        {canManage && (
          <>
            {action("revoke-sessions", "Revoke sessions", LogOut, !isSelf)}
            {action("deactivate", "Deactivate", UserX, member.isActive && !isSelf, true)}
            {action("reactivate", "Reactivate", UserCheck, !member.isActive && (member.hasPin || member.hasPassword))}
          </>
        )}
      </div>
    </Modal>
  );
}
