"use client";

import React from "react";
import type { UserRole } from "@prisma/client";
import { Badge } from "@/components/ui/Badge";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { formatRelativeTime } from "@/lib/utils";

interface StaffMemberRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
}

const columns: DataTableColumn<StaffMemberRow>[] = [
  {
    key: "name",
    header: "Staff Member",
    render: (row) => (
      <div>
        <p className="font-semibold text-zinc-900">{row.name}</p>
        <p className="text-xs text-zinc-500">{row.email}</p>
      </div>
    ),
  },
  {
    key: "role",
    header: "Role",
    render: (row) => (
      <Badge variant="neutral" className="font-mono">
        {row.role}
      </Badge>
    ),
  },
  {
    key: "status",
    header: "Status",
    render: (row) => (
      <Badge variant={row.isActive ? "success" : "danger"}>
        {row.isActive ? "Active" : "Inactive"}
      </Badge>
    ),
  },
  {
    key: "lastLogin",
    header: "Last Login",
    className: "text-right text-xs text-zinc-500",
    render: (row) =>
      row.lastLoginAt ? formatRelativeTime(row.lastLoginAt) : "Never",
  },
];

export function StaffDirectoryTable({ staff }: { staff: StaffMemberRow[] }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-5">
        <div>
          <h2 className="text-lg font-bold text-zinc-900">Team & Roles</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Active accounts scoped strictly to your restaurant tenant. Use the
            form above to add or edit staff roles anytime.
          </p>
        </div>
        <Badge variant="info">{staff.length} member(s)</Badge>
      </div>

      <DataTable
        columns={columns}
        data={staff}
        keyExtractor={(row) => row.id}
        emptyTitle="No team members"
        emptyDescription="Owner and staff accounts will appear here."
      />
    </div>
  );
}
