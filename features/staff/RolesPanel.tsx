"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { UserRole } from "@prisma/client";
import { Copy, Eye, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/ToastProvider";
import { defaultScope } from "@/lib/access";
import {
  PERMISSION_DEFINITIONS,
  resolveEffectivePermissions,
  ROLE_LABELS,
  type DataVisibilityScope,
  type PermissionKey,
  type PermissionMap,
} from "@/lib/rbac";
import { PermissionChecklist } from "./PermissionChecklist";
import type { TeamMember, TeamRole } from "./team";

const BASE_ROLES: UserRole[] = ["MANAGER", "KITCHEN", "WAITER", "CASHIER", "RIDER", "RECEPTIONIST", "CLEANING", "ACCOUNTANT"];

const SCOPES: [DataVisibilityScope, string][] = [
  ["ENTIRE_RESTAURANT", "All tables and orders"],
  ["ASSIGNED_TABLES", "Own and unassigned tables"],
  ["ASSIGNED_ZONE", "Own zone"],
  ["ASSIGNED_STATION", "Own kitchen station"],
  ["ASSIGNED_DELIVERIES", "Own deliveries"],
  ["NO_ACCESS", "No tables"],
];

const select = "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900";

export function useSave() {
  const router = useRouter();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const save = async (url: string, method: string, body: unknown, done: string) => {
    setSaving(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!res.ok) {
        const failure = await res.json().catch(() => null);
        toast({ variant: "error", title: failure?.error?.message ?? "Could not save. Try again." });
        return false;
      }
      toast({ variant: "success", title: done });
      router.refresh();
      return true;
    } finally {
      setSaving(false);
    }
  };

  return { save, saving };
}

const toggle = (map: PermissionMap, key: PermissionKey) => ({ ...map, [key]: !map[key] });

function RoleBuilder({ roles }: { roles: TeamRole[] }) {
  const { save, saving } = useSave();
  const [name, setName] = useState("");
  const [baseRole, setBaseRole] = useState<UserRole>("WAITER");
  const [scope, setScope] = useState(defaultScope("WAITER"));
  const [permissions, setPermissions] = useState(() => resolveEffectivePermissions("WAITER"));

  const applyTemplate = (role: UserRole, from = resolveEffectivePermissions(role), visibility = defaultScope(role)) => {
    setBaseRole(role);
    setPermissions(from);
    setScope(visibility);
  };

  return (
    <div className="space-y-4">
      {roles.length > 0 && (
        <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
          {roles.map((role) => (
            <li key={role.id} className="flex items-center justify-between gap-2 px-4 py-2">
              <p className="text-sm font-semibold text-zinc-900">
                {role.name}
                <span className="ml-2 font-normal text-zinc-500">based on {ROLE_LABELS[role.baseRole]}</span>
              </p>
              <span className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Duplicate ${role.name}`}
                  onClick={() => {
                    setName(`${role.name} copy`);
                    applyTemplate(role.baseRole, resolveEffectivePermissions(role.baseRole, role.permissions), role.scope);
                  }}
                >
                  <Copy className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Delete ${role.name}`}
                  onClick={() => {
                    if (window.confirm(`Delete "${role.name}"? Its members keep the ${ROLE_LABELS[role.baseRole]} defaults.`)) {
                      void save(`/api/staff/roles/${role.id}`, "DELETE", undefined, "Role deleted");
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4 text-rose-600" />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <form
        className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4"
        onSubmit={async (event) => {
          event.preventDefault();
          // Every permission is stored, so unticking a default really removes it.
          const complete = Object.fromEntries(PERMISSION_DEFINITIONS.map((p) => [p.key, !!permissions[p.key]]));
          if (await save("/api/staff/roles", "POST", { name, baseRole, scope, permissions: complete }, "Role created")) {
            setName("");
          }
        }}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="Role name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
          <label className="space-y-1.5 text-xs font-semibold text-zinc-600">
            Starts from
            <select className={select} value={baseRole} onChange={(e) => applyTemplate(e.target.value as UserRole)}>
              {BASE_ROLES.map((role) => (
                <option key={role} value={role}>{ROLE_LABELS[role]}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5 text-xs font-semibold text-zinc-600">
            Can see
            <select className={select} value={scope} onChange={(e) => setScope(e.target.value as DataVisibilityScope)}>
              {SCOPES.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
        </div>
        <PermissionChecklist value={permissions} onToggle={(key) => setPermissions((p) => toggle(p, key))} />
        <Button type="submit" variant="secondary" isLoading={saving}>Create role</Button>
      </form>
    </div>
  );
}

/** Reviews one person's effective permissions and stores only their differences. */
function EmployeeAccess({ member, roles }: { member: TeamMember; roles: TeamRole[] }) {
  const { save, saving } = useSave();
  const custom = roles.find((r) => r.id === member.customRoleId)?.permissions;
  const inherited = resolveEffectivePermissions(member.role, custom);
  const [value, setValue] = useState(() => resolveEffectivePermissions(member.role, custom, member.permissionOverrides));

  const overrides = () => {
    const changed = PERMISSION_DEFINITIONS.filter((p) => !!value[p.key] !== !!inherited[p.key]);
    return changed.length ? Object.fromEntries(changed.map((p) => [p.key, !!value[p.key]])) : null;
  };

  return (
    <div className="space-y-3">
      <PermissionChecklist value={value} onToggle={(key) => setValue((v) => toggle(v, key))} />
      <Button
        variant="secondary"
        isLoading={saving}
        onClick={() => void save(`/api/staff/${member.id}`, "PATCH", { permissionOverrides: overrides() }, `${member.name}'s access saved`)}
      >
        Save access
      </Button>
    </div>
  );
}

export function RolesPanel({ roles, members }: { roles: TeamRole[]; members: TeamMember[] }) {
  const employees = members.filter((m) => m.role !== "OWNER");
  const [selectedId, setSelectedId] = useState("");
  const selected = employees.find((m) => m.id === selectedId);

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-zinc-900">Custom roles</h2>
        <RoleBuilder roles={roles} />
      </section>
      <section className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
        <h2 className="text-sm font-bold text-zinc-900">One employee&apos;s access</h2>
        <select aria-label="Employee" className={select} value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
          <option value="">Choose an employee</option>
          {employees.map((m) => (
            <option key={m.id} value={m.id}>{m.name} ({ROLE_LABELS[m.role]})</option>
          ))}
        </select>
        {selected && <EmployeeAccess key={selected.id} member={selected} roles={roles} />}
      </section>
    </div>
  );
}

export function PreviewPanel({ members }: { members: TeamMember[] }) {
  const { toast } = useToast();
  const [target, setTarget] = useState("role:WAITER");

  const start = async () => {
    const res = await fetch("/api/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target }),
    });
    const body = await res.json().catch(() => null);
    if (res.ok) window.location.assign(body.href);
    else toast({ variant: "error", title: body?.error?.message ?? "Could not start the preview." });
  };

  return (
    <div className="max-w-md space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
      <p className="text-sm text-zinc-600">See the workspace exactly as your team does. Nothing can be changed while previewing.</p>
      <select aria-label="Role or employee to preview" className={select} value={target} onChange={(e) => setTarget(e.target.value)}>
        <optgroup label="Roles">
          {BASE_ROLES.map((role) => (
            <option key={role} value={`role:${role}`}>{ROLE_LABELS[role]}</option>
          ))}
        </optgroup>
        <optgroup label="Employees">
          {members.filter((m) => m.role !== "OWNER" && m.isActive).map((m) => (
            <option key={m.id} value={`user:${m.id}`}>{m.name} ({ROLE_LABELS[m.role]})</option>
          ))}
        </optgroup>
      </select>
      <Button variant="secondary" onClick={() => void start()} leftIcon={<Eye className="h-4 w-4" />}>Start preview</Button>
    </div>
  );
}
