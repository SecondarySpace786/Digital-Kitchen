"use client";

import { sizedImage } from "@/lib/image-url";
import { TimeAgo } from "@/components/ui/TimeAgo";
import React, { useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { RefreshButton } from "@/components/realtime/RefreshButton";
import { useLiveRouterRefresh } from "@/components/realtime/hooks";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/ToastProvider";
import { contactEmail } from "@/lib/employee";
import { ROLE_LABELS } from "@/lib/rbac";
import { TOPICS } from "@/lib/realtime/topics";
import type { StaffMember } from "@/services/staff.service";
import { ActivityDialog } from "./ActivityDialog";
import { accountStatus, assignmentSummary, isRestored, mayManage } from "./member";
import { MemberDialog, type MemberAction } from "./MemberDialog";
import { requestJson } from "./request";
import { ResetCredentialDialog } from "./ResetCredentialDialog";
import { SuccessDialog } from "./SuccessDialog";
import type { TeamOptions } from "./team";
import type { StepId } from "./wizard/draft";
import { EmployeeWizard, type Saved } from "./wizard/EmployeeWizard";
import { SELECT_CLASS } from "./wizard/fields";

const PAGE_SIZE = 10;

type Open =
  | { view: "create" }
  | { view: "success"; saved: Saved }
  | { view: "profile" | "activity"; id: string }
  | { view: "edit"; id: string; step: StepId }
  | { view: "credential"; id: string; kind: "pin" | "password"; activate?: boolean }
  | null;

export function StaffManager({
  initialStaff,
  options,
  actor,
}: {
  initialStaff: StaffMember[];
  options: TeamOptions;
  actor: { id: string; isOwner: boolean; restaurantName: string; restaurantSlug: string };
}) {
  const { toast } = useToast();
  const { refresh } = useLiveRouterRefresh(TOPICS.staff);
  const [open, setOpen] = useState<Open>(null);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const selected = open && "id" in open ? initialStaff.find((m) => m.id === open.id) : undefined;
  const close = () => setOpen(null);

  const matches = initialStaff.filter((m) => {
    const text = `${m.name} ${m.employeeCode ?? ""} ${contactEmail(m.email)} ${m.phone ?? ""}`.toLowerCase();
    if (!text.includes(query.trim().toLowerCase())) return false;
    if (role && m.role !== role) return false;
    if (status === "restored") return isRestored(m);
    return !status || accountStatus(m).key === status;
  });
  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);

  const filter = (set: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    set(event.target.value);
    setPage(0);
  };

  const simpleAction = async (member: StaffMember, action: "invite" | "revoke-sessions" | "deactivate" | "reactivate") => {
    if (action === "deactivate" && !window.confirm(`Deactivate ${member.name}? They are signed out and their tables are released.`)) return;
    try {
      const { invitation } = await requestJson<Saved>(`/api/staff/${member.id}/actions`, "POST", { action });
      if (invitation && !invitation.sent) toast({ variant: "error", title: "Invitation not sent", description: invitation.reason });
      else toast({ variant: "success", title: { invite: "Invitation sent", "revoke-sessions": "Signed out everywhere", deactivate: "Account deactivated", reactivate: "Account reactivated" }[action] });
      await refresh();
    } catch (error) {
      toast({ variant: "error", title: (error as Error).message });
    }
  };

  const handle = (member: StaffMember, action: MemberAction) => {
    const { id } = member;
    if (action === "edit") return setOpen({ view: "edit", id, step: "personal" });
    if (action === "permissions") return setOpen({ view: "edit", id, step: "role" });
    if (action === "assignments") return setOpen({ view: "edit", id, step: "assignments" });
    if (action === "reset-pin") return setOpen({ view: "credential", id, kind: "pin" });
    if (action === "reset-password") return setOpen({ view: "credential", id, kind: "password" });
    if (action === "activate") return setOpen({ view: "credential", id, kind: "pin", activate: true });
    if (action === "activity") return setOpen({ view: "activity", id });
    void simpleAction(member, action);
  };

  const columns: DataTableColumn<StaffMember>[] = [
    {
      key: "name",
      header: "Employee",
      render: (m) => (
        <div className="flex min-w-48 items-center gap-2.5">
          {m.avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={sizedImage(m.avatarUrl, 160)} loading="lazy" alt="" className="h-9 w-9 shrink-0 rounded-xl object-cover" />
          ) : (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-xs font-bold text-amber-800">{m.name.slice(0, 2).toUpperCase()}</span>
          )}
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-zinc-900">{m.name}</span>
            <span className="block truncate text-[11px] text-zinc-500">{contactEmail(m.email) || "No email"}</span>
            {isRestored(m) && <Badge variant="warning" className="text-[10px]">Restored account</Badge>}
          </span>
        </div>
      ),
    },
    { key: "id", header: "ID", className: "font-mono text-[11px] whitespace-nowrap", render: (m) => m.employeeCode ?? "—" },
    { key: "role", header: "Role", render: (m) => <Badge variant="neutral" className="text-[10px] whitespace-nowrap">{options.roles.find((r) => r.id === m.customRoleId)?.name ?? ROLE_LABELS[m.role]}</Badge> },
    { key: "assignment", header: "Assignment", className: "text-[11px]", render: assignmentSummary },
    {
      key: "shift",
      header: "Shift",
      className: "text-[11px] whitespace-nowrap",
      render: (m) => (
        <>
          <span className="block">{m.workProfile.schedule ? `${m.workProfile.schedule.start}–${m.workProfile.schedule.end}` : "Not scheduled"}</span>
          {m.onShift && <Badge variant="success" className="text-[10px]">On shift</Badge>}
        </>
      ),
    },
    { key: "status", header: "Status", render: (m) => <Badge variant={accountStatus(m).variant} className="text-[10px] whitespace-nowrap">{accountStatus(m).label}</Badge> },
    { key: "lastLogin", header: "Last login", className: "text-[11px] text-zinc-500 whitespace-nowrap", render: (m) => (m.lastLoginAt ? <TimeAgo date={m.lastLoginAt} /> : "Never") },
    { key: "actions", header: "", className: "text-right", render: (m) => <Button size="sm" variant="outline" onClick={() => setOpen({ view: "profile", id: m.id })}>Manage</Button> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-zinc-900">Team &amp; Roles</h2>
          <p className="mt-0.5 text-[11px] text-zinc-500 sm:text-xs">
            Staff sign in at /staff/{actor.restaurantSlug} with their Employee ID and their own PIN or password.
          </p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Button size="sm" variant="secondary" className="h-9" leftIcon={<UserPlus className="h-3.5 w-3.5" />} onClick={() => setOpen({ view: "create" })}>
            Add Staff Member
          </Button>
          <RefreshButton onRefresh={refresh} />
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_12rem_12rem]">
        <Input type="search" name="team-search" autoComplete="off" aria-label="Search employees" placeholder="Search name, ID, email or phone" leftIcon={<Search className="h-4 w-4" />} value={query} onChange={filter(setQuery)} />
        <select aria-label="Filter by role" className={SELECT_CLASS} value={role} onChange={filter(setRole)}>
          <option value="">All roles</option>
          {Object.entries(ROLE_LABELS).filter(([key]) => key !== "SUPER_ADMIN").map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>
        <select aria-label="Filter by status" className={SELECT_CLASS} value={status} onChange={filter(setStatus)}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending activation</option>
          <option value="inactive">Inactive</option>
          <option value="restored">Restored</option>
        </select>
      </div>

      <DataTable columns={columns} data={matches.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)} keyExtractor={(m) => m.id} emptyTitle="No team members found" emptyDescription="Change the filters or add a team member." />

      <div className="flex items-center justify-between text-xs text-zinc-500">
        <span>{matches.length} of {initialStaff.length} team members</span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</Button>
          <span>Page {current + 1} of {pages}</span>
          <Button size="sm" variant="outline" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</Button>
        </div>
      </div>

      {open?.view === "create" && (
        <EmployeeWizard options={options} isOwner={actor.isOwner} onClose={close} onSaved={(saved) => { setOpen({ view: "success", saved }); void refresh(); }} />
      )}
      {open?.view === "edit" && selected && (
        <EmployeeWizard member={selected} startAt={open.step} options={options} isOwner={actor.isOwner} onClose={close} onSaved={() => { close(); toast({ variant: "success", title: "Employee updated" }); void refresh(); }} />
      )}
      {open?.view === "success" && (
        <SuccessDialog saved={open.saved} options={options} restaurantName={actor.restaurantName} restaurantSlug={actor.restaurantSlug} onClose={close} onAddAnother={() => setOpen({ view: "create" })} />
      )}
      {open?.view === "profile" && selected && (
        <MemberDialog member={selected} canManage={mayManage(actor, selected)} isSelf={selected.id === actor.id} onClose={close} onAction={(action) => handle(selected, action)} />
      )}
      {open?.view === "activity" && selected && <ActivityDialog member={selected} onClose={close} />}
      {open?.view === "credential" && selected && (
        <ResetCredentialDialog member={selected} kind={open.kind} activate={open.activate} onClose={close} onDone={() => { close(); void refresh(); }} />
      )}
    </div>
  );
}
