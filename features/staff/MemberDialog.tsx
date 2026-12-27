"use client";

import React, { useState } from "react";
import { Activity, Download, Eye, FileText, KeyRound, LogOut, Mail, Pencil, ShieldCheck, Table2, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { contactEmail, describeSchedule, EMPLOYEE_DOCUMENT_CATEGORIES, type EmployeeDocument } from "@/lib/employee";
import { ROLE_LABELS } from "@/lib/rbac";
import { formatRelativeTime } from "@/lib/utils";
import type { StaffMember } from "@/services/staff.service";
import { buildDocumentUrl, DocumentPreviewModal } from "./EmployeeDocumentsField";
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
  const [previewDoc, setPreviewDoc] = useState<EmployeeDocument | null>(null);
  const documents = member.workProfile.documents ?? [];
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

      {/* Employee Documents Section */}
      <div className="mt-4 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-600">
            <FileText className="h-3.5 w-3.5 text-amber-600" />
            Documents ({documents.length})
          </p>
          {canManage && (
            <button
              type="button"
              onClick={() => onAction("edit")}
              className="text-[11px] font-semibold text-amber-700 hover:underline cursor-pointer"
            >
              Manage / Replace
            </button>
          )}
        </div>
        {documents.length === 0 ? (
          <p className="text-xs text-zinc-500">
            No CV or supporting documents uploaded yet.
          </p>
        ) : (
          <div className="space-y-1.5">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-zinc-900">
                    {doc.originalName}
                  </p>
                  <p className="text-[10px] text-zinc-500">
                    {doc.label || EMPLOYEE_DOCUMENT_CATEGORIES[doc.category]}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    title="Preview"
                    aria-label={`Preview ${doc.originalName}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <a
                    href={buildDocumentUrl(doc, "attachment")}
                    title="Download"
                    aria-label={`Download ${doc.originalName}`}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {previewDoc && (
        <DocumentPreviewModal
          doc={previewDoc}
          onClose={() => setPreviewDoc(null)}
        />
      )}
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
