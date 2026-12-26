"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ROLE_LABELS } from "@/lib/rbac";
import { cn } from "@/lib/utils";
import { useSave } from "./RolesPanel";
import type { TeamMember, TeamOptions } from "./team";

const select = "h-10 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900";

function WaiterTables({ waiter, tables }: { waiter: TeamMember; tables: TeamOptions["tables"] }) {
  const { save, saving } = useSave();
  const mine = tables.filter((t) => t.assignedWaiterId === waiter.id).map((t) => t.id);
  const [chosen, setChosen] = useState(mine);
  const dirty = chosen.length !== mine.length || chosen.some((id) => !mine.includes(id));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {tables.map((table) => {
          const active = chosen.includes(table.id);
          const holder = table.assignedWaiterId !== waiter.id ? table.assignedWaiterName : null;
          return (
            <button
              key={table.id}
              type="button"
              aria-pressed={active}
              title={holder ? `Currently with ${holder}` : table.zone}
              onClick={() => setChosen(active ? chosen.filter((id) => id !== table.id) : [...chosen, table.id])}
              className={cn(
                "min-h-10 min-w-12 cursor-pointer rounded-lg border px-2 text-sm font-semibold",
                active ? "border-amber-600 bg-amber-50 text-amber-800" : "border-zinc-200 text-zinc-700",
                holder && !active && "border-dashed text-zinc-400"
              )}
            >
              {table.number}
            </button>
          );
        })}
      </div>
      {dirty && (
        <Button size="sm" variant="secondary" isLoading={saving} onClick={() => void save(`/api/staff/${waiter.id}/tables`, "PUT", { tableIds: chosen }, `Tables updated for ${waiter.name}`)}>
          Save tables
        </Button>
      )}
    </div>
  );
}

/** Which tables, station or rider profile each person is responsible for. */
export function AssignmentsPanel({ members, options }: { members: TeamMember[]; options: TeamOptions }) {
  const { save } = useSave();
  const assignable = members.filter((m) => m.isActive && ["WAITER", "KITCHEN", "RIDER"].includes(m.role));
  const unassigned = options.tables.filter((t) => !t.assignedWaiterId);

  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-600">
        {unassigned.length
          ? `Without a waiter, visible to every waiter: ${unassigned.map((t) => t.number).join(", ")}.`
          : "Every table has a waiter."}
      </p>
      {assignable.length === 0 && (
        <p className="rounded-xl border border-dashed border-zinc-200 p-6 text-center text-sm text-zinc-500">
          Add a waiter, chef or rider to assign work.
        </p>
      )}
      {assignable.map((member) => (
        <div key={member.id} className="space-y-2 rounded-xl border border-zinc-200 bg-white p-4">
          <p className="text-sm font-bold text-zinc-900">
            {member.name}
            <span className="ml-2 font-normal text-zinc-500">{ROLE_LABELS[member.role]}</span>
          </p>
          {member.role === "WAITER" && <WaiterTables key={JSON.stringify(options.tables)} waiter={member} tables={options.tables} />}
          {member.role === "KITCHEN" && (
            <select
              aria-label={`Station for ${member.name}`}
              className={select}
              value={member.assignedStationId ?? ""}
              onChange={(e) => void save(`/api/staff/${member.id}`, "PATCH", { stationIds: e.target.value ? [e.target.value] : [] }, "Station updated")}
            >
              <option value="">All stations</option>
              {options.stations.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          )}
          {member.role === "RIDER" && (
            <select
              aria-label={`Rider profile for ${member.name}`}
              className={select}
              value={member.workProfile.riderCode ?? member.employeeCode ?? ""}
              onChange={(e) => void save(`/api/staff/${member.id}`, "PATCH", { riderCode: e.target.value || null }, "Rider profile linked")}
            >
              <option value="">Not linked to a rider profile</option>
              {options.riders.map((r) => (
                <option key={r.riderCode} value={r.riderCode}>{r.name} ({r.riderCode})</option>
              ))}
            </select>
          )}
        </div>
      ))}
    </div>
  );
}
