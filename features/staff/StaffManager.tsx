"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import type { UserRole } from "@prisma/client";
import { Edit3, Plus, RefreshCw, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatRelativeTime } from "@/lib/utils";

type StaffRoleKey = "MANAGER" | "WAITER" | "KITCHEN" | "CASHIER";

interface CustomRoleOption {
  id: string;
  label: string;
  baseRole: StaffRoleKey;
}

const DEFAULT_ROLE_OPTIONS: Array<{ value: StaffRoleKey; label: string }> = [
  { value: "MANAGER", label: "MANAGER" },
  { value: "WAITER", label: "WAITER" },
  { value: "KITCHEN", label: "KITCHEN" },
  { value: "CASHIER", label: "CASHIER" },
];

export interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  isActive: boolean;
  assignedStationId: string | null;
  assignedStation: { id: string; name: string; code: string } | null;
  lastLoginAt: string | null;
}

interface StationOption {
  id: string;
  name: string;
  code: string;
}

export function StaffManager({
  initialStaff,
  stations,
}: {
  initialStaff: StaffRow[];
  stations: StationOption[];
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [staff, setStaff] = useState(initialStaff);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<StaffRow | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<StaffRoleKey>("WAITER");
  const [selectedRoleKey, setSelectedRoleKey] = useState<string>("WAITER");
  const [customRoles, setCustomRoles] = useState<CustomRoleOption[]>([]);
  const [addRoleModalOpen, setAddRoleModalOpen] = useState(false);
  const [newRoleLabel, setNewRoleLabel] = useState("");
  const [newRoleBase, setNewRoleBase] = useState<StaffRoleKey>("WAITER");
  const [phone, setPhone] = useState("");
  const [assignedStationId, setAssignedStationId] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshStaff = async () => {
    if (refreshing) return;
    setRefreshing(true);
    router.refresh();
    await new Promise((r) => setTimeout(r, 400));
    setRefreshing(false);
    toast({ variant: "success", title: "Staff directory refreshed" });
  };

  function openCreateModal() {
    setEditingMember(null);
    setName("");
    setEmail("");
    setPassword("");
    setRole("WAITER");
    setSelectedRoleKey("WAITER");
    setPhone("");
    setAssignedStationId("");
    setIsActive(true);
    setModalOpen(true);
  }

  function openEditModal(member: StaffRow) {
    setEditingMember(member);
    setName(member.name);
    setEmail(member.email);
    setPassword("");
    const nextRole =
      member.role === "OWNER" || member.role === "SUPER_ADMIN"
        ? "MANAGER"
        : member.role;
    setRole(nextRole);
    setSelectedRoleKey(member.role === "OWNER" ? "OWNER" : nextRole);
    setPhone(member.phone ?? "");
    setAssignedStationId(member.assignedStationId ?? "");
    setIsActive(member.isActive);
    setModalOpen(true);
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);

    try {
      const endpoint = editingMember
        ? `/api/staff/${editingMember.id}`
        : "/api/staff";
      const method = editingMember ? "PATCH" : "POST";

      const payload = editingMember
        ? {
            name,
            role: editingMember.role === "OWNER" ? "OWNER" : role,
            phone,
            assignedStationId: role === "KITCHEN" ? assignedStationId || null : null,
            isActive,
          }
        : {
            name,
            email,
            password,
            role,
            phone,
            assignedStationId: role === "KITCHEN" ? assignedStationId : "",
          };

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Could not save staff member",
          description: body?.error?.message ?? "Please verify the form fields.",
        });
        return;
      }

      const saved = body.member as StaffRow;
      setStaff((prev) =>
        editingMember
          ? prev.map((m) => (m.id === saved.id ? saved : m))
          : [...prev, saved]
      );
      setModalOpen(false);
      toast({
        variant: "success",
        title: editingMember ? "Staff updated" : "Staff account created",
        description: `${saved.name} (${saved.role}) is ready to sign in.`,
      });
      router.refresh();
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to save team member.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  const columns: DataTableColumn<StaffRow>[] = [
    {
      key: "name",
      header: "Team Member",
      render: (row) => (
        <div className="min-w-0">
          <p className="text-xs font-semibold text-zinc-900">{row.name}</p>
          <p className="truncate text-[11px] text-zinc-500">{row.email}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role & Station",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1">
          <Badge variant="neutral" className="font-mono text-[10px] px-1.5 py-0.5">
            {row.role}
          </Badge>
          {row.assignedStation && (
            <Badge variant="info" className="text-[10px] px-1.5 py-0.5">
              {row.assignedStation.name}
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <Badge
          variant={row.isActive ? "success" : "danger"}
          className="text-[10px] px-1.5 py-0.5"
        >
          {row.isActive ? "Active" : "Disabled"}
        </Badge>
      ),
    },
    {
      key: "lastLogin",
      header: "Last Login",
      className: "text-[11px] text-zinc-500",
      render: (row) =>
        row.lastLoginAt ? formatRelativeTime(row.lastLoginAt) : "Never",
    },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (row) => (
        <Button
          size="sm"
          variant="ghost"
          className="h-8 px-2 text-xs"
          leftIcon={<Edit3 className="h-3.5 w-3.5" />}
          onClick={() => openEditModal(row)}
        >
          Edit
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-zinc-900">Team &amp; Roles</h2>
          <p className="mt-0.5 text-[11px] sm:text-xs text-zinc-500">
            Create Waiter, Kitchen, Cashier, and Manager accounts isolated to
            your restaurant.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <Button
            size="sm"
            variant="secondary"
            className="h-9"
            leftIcon={<UserPlus className="h-3.5 w-3.5" />}
            onClick={openCreateModal}
          >
            Add Staff Member
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-9"
            disabled={refreshing}
            leftIcon={
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
            }
            onClick={() => {
              if (typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("tableos-staff-refresh"));
              }
              void handleRefreshStaff();
            }}
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={staff}
        keyExtractor={(row) => row.id}
        emptyTitle="No team members yet"
        emptyDescription="Add waiters, kitchen staff, managers, and cashiers."
        emptyAction={
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={openCreateModal}
          >
            Add Staff Member
          </Button>
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!addRoleModalOpen) setModalOpen(false);
        }}
        title={editingMember ? "Edit Staff Member" : "Add Team Member"}
        description="Staff members sign in at /login using these credentials."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Full Name"
            placeholder="Bilal Ahmed"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          {!editingMember && (
            <>
              <Input
                label="Email"
                type="email"
                placeholder="bilal@restaurant.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <Input
                label="Initial Password"
                type="password"
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="staff-role"
                  className="block text-xs font-semibold uppercase tracking-wide text-zinc-600"
                >
                  Role
                </label>
                {editingMember?.role !== "OWNER" && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewRoleLabel("");
                      setNewRoleBase(role);
                      setAddRoleModalOpen(true);
                    }}
                    title="Add new role"
                    aria-label="Add new role"
                    className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-700 transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <select
                id="staff-role"
                disabled={editingMember?.role === "OWNER"}
                value={
                  editingMember?.role === "OWNER" ? "OWNER" : selectedRoleKey
                }
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedRoleKey(val);
                  const customMatch = customRoles.find((r) => r.id === val);
                  setRole(
                    customMatch ? customMatch.baseRole : (val as StaffRoleKey)
                  );
                }}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900 disabled:bg-zinc-50"
              >
                {editingMember?.role === "OWNER" && (
                  <option value="OWNER">OWNER</option>
                )}
                {DEFAULT_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
                {customRoles.map((cr) => (
                  <option key={cr.id} value={cr.id}>
                    {cr.label} ({cr.baseRole})
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="Phone (Optional)"
              placeholder="+92 300 0000000"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          {role === "KITCHEN" && editingMember?.role !== "OWNER" && (
            <div className="space-y-1.5">
              <label
                htmlFor="staff-station"
                className="block text-xs font-semibold uppercase tracking-wide text-zinc-600"
              >
                Assigned Kitchen Station
              </label>
              <select
                id="staff-station"
                value={assignedStationId}
                onChange={(e) => setAssignedStationId(e.target.value)}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900"
              >
                <option value="">All Stations</option>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {editingMember && (
            <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300"
              />
              Account active (can sign in)
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="secondary" isLoading={isSubmitting}>
              {editingMember ? "Save Changes" : "Create Account"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Quick-Add New Role Popup */}
      <Modal
        open={addRoleModalOpen}
        onClose={() => setAddRoleModalOpen(false)}
        size="sm"
        title="Add New Role"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const label = newRoleLabel.trim().toUpperCase();
            if (!label) return;
            const id = `custom:${label}`;
            setCustomRoles((prev) =>
              prev.some((r) => r.id === id)
                ? prev.map((r) =>
                    r.id === id ? { ...r, baseRole: newRoleBase } : r
                  )
                : [...prev, { id, label, baseRole: newRoleBase }]
            );
            setSelectedRoleKey(id);
            setRole(newRoleBase);
            setAddRoleModalOpen(false);
          }}
          className="space-y-4"
        >
          <Input
            label="Role Name"
            placeholder="e.g. BARISTA, HOST, CHEF"
            value={newRoleLabel}
            onChange={(e) => setNewRoleLabel(e.target.value)}
            autoFocus
            required
          />
          <div className="space-y-1.5">
            <label
              htmlFor="custom-role-base"
              className="block text-xs font-semibold uppercase tracking-wide text-zinc-600"
            >
              Permission Level
            </label>
            <select
              id="custom-role-base"
              value={newRoleBase}
              onChange={(e) => setNewRoleBase(e.target.value as StaffRoleKey)}
              className="h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900"
            >
              {DEFAULT_ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setAddRoleModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="secondary">
              Add &amp; Select
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
