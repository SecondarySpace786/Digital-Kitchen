"use client";

import React from "react";
import { Button } from "@/components/ui/Button";
import { describeSchedule } from "@/lib/employee";
import { resolveEmail } from "@/lib/email-address";
import { PERMISSION_DEFINITIONS, resolveEffectivePermissions, ROLE_LABELS } from "@/lib/rbac";
import type { TeamOptions } from "../team";
import type { Draft, StepId } from "./draft";

type Rows = [string, React.ReactNode][];

const list = (values: string[]) => values.join(", ") || "None";

function Summary({ title, rows, onEdit }: { title: string; rows: Rows; onEdit: () => void }) {
  return (
    <section className="rounded-2xl border border-zinc-200 p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-bold text-zinc-900">{title}</h3>
        <Button size="sm" variant="outline" onClick={onEdit}>Edit</Button>
      </div>
      <dl className="space-y-1 text-xs">
        {rows.map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="w-32 shrink-0 text-zinc-500">{label}</dt>
            <dd className="min-w-0 break-words font-medium text-zinc-900">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ReviewStep({
  draft,
  options,
  employeeId,
  editing,
  goTo,
}: {
  draft: Draft;
  options: TeamOptions;
  employeeId: string;
  editing: boolean;
  goTo: (step: StepId) => void;
}) {
  const custom = options.roles.find((r) => r.id === draft.customRoleId);
  const effective = resolveEffectivePermissions(draft.role, custom?.permissions, draft.permissionOverrides);
  const label = (key: string) => PERMISSION_DEFINITIONS.find((p) => p.key === key)?.label ?? key;
  const overrides = Object.entries(draft.permissionOverrides).map(([key, on]) => `${label(key)}: ${on ? "on" : "off"}`);
  const methods = [draft.usePin && "PIN", draft.usePassword && "Password"].filter(Boolean) as string[];
  const pending = draft.status === "PENDING";

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Summary title="Employee" onEdit={() => goTo("personal")} rows={[
        // eslint-disable-next-line @next/next/no-img-element
        ["Picture", draft.avatarUrl ? <img key="avatar" src={draft.avatarUrl} alt="" className="h-10 w-10 rounded-xl object-cover" /> : "None"],
        ["Full name", draft.name],
        ["Employee ID", employeeId],
        ["Email", draft.email ? resolveEmail(draft.email) : "None"],
        ["Phone", draft.phone || "None"],
        ["Joining date", draft.joinedAt || "Not set"],
        ["CV / Documents", list(draft.documents.map((d) => d.originalName))],
      ]} />
      <Summary title="Role" onEdit={() => goTo("role")} rows={[
        ["Role", custom?.name ?? ROLE_LABELS[draft.role]],
        ["Permissions", list(PERMISSION_DEFINITIONS.filter((p) => effective[p.key]).map((p) => p.label))],
        ["Custom changes", list(overrides)],
      ]} />
      <Summary title="Assignments" onEdit={() => goTo("assignments")} rows={[
        ["Tables", list(options.tables.filter((t) => draft.tableIds.includes(t.id)).map((t) => t.number))],
        ["Zones", list(draft.zones)],
        ["Stations", list(options.stations.filter((s) => draft.stationIds.includes(s.id)).map((s) => s.name))],
        ["Shift", describeSchedule(draft.schedule)],
      ]} />
      {!editing && (
        <Summary title="Account" onEdit={() => goTo("credentials")} rows={[
          ["Status", { ACTIVE: "Active", INACTIVE: "Inactive", PENDING: "Pending activation" }[draft.status]],
          ["Login methods", pending ? "Chosen by the employee" : list(methods)],
          ["PIN", !pending && draft.usePin ? "Configured" : "Not set"],
          ["Password", !pending && draft.usePassword ? "Configured" : "Not set"],
        ]} />
      )}
    </div>
  );
}
