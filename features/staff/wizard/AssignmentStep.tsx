"use client";

import React from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SHIFT_PRESETS, WEEK_DAYS, type ShiftKey, type WorkSchedule } from "@/lib/employee";
import { ROLE_LABELS } from "@/lib/rbac";
import type { TeamOptions } from "../team";
import { Chip, FieldError, FieldLabel, SELECT_CLASS, toggleIn } from "./fields";
import type { Draft, Errors, Update } from "./draft";

interface StepProps {
  draft: Draft;
  update: Update;
  options: TeamOptions;
  memberId?: string;
}

const zonesOf = (options: TeamOptions) => [...new Set(options.tables.map((t) => t.zone))];
const empty = (text: string) => <p className="text-xs text-zinc-500">{text}</p>;

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <FieldLabel>{title}</FieldLabel>
      {children}
    </div>
  );
}

function WaiterTables({ draft, update, options, memberId }: StepProps) {
  if (!options.tables.length) return empty("Add tables under Tables & QR first.");
  const moving = options.tables.filter((t) => draft.tableIds.includes(t.id) && t.assignedWaiterId && t.assignedWaiterId !== memberId);
  return (
    <div className="space-y-3">
      {zonesOf(options).map((zone) => {
        const tables = options.tables.filter((t) => t.zone === zone);
        const all = tables.every((t) => draft.tableIds.includes(t.id));
        return (
          <Group key={zone} title={zone}>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => update({ tableIds: all ? draft.tableIds.filter((id) => !tables.some((t) => t.id === id)) : [...new Set([...draft.tableIds, ...tables.map((t) => t.id)])] })}>
                {all ? "Clear zone" : "Select zone"}
              </Button>
              {tables.map((t) => (
                <Chip key={t.id} selected={draft.tableIds.includes(t.id)} onClick={() => update({ tableIds: toggleIn(draft.tableIds, t.id) })}>
                  Table {t.number}
                  {t.assignedWaiterName && t.assignedWaiterId !== memberId && <span className="ml-1 font-normal text-zinc-500">· {t.assignedWaiterName}</span>}
                </Chip>
              ))}
            </div>
          </Group>
        );
      })}
      {moving.length > 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          {moving.map((t) => `Table ${t.number} will move from ${t.assignedWaiterName}`).join(". ")}.
        </p>
      )}
    </div>
  );
}

function Zones({ draft, update, options, label }: StepProps & { label: string }) {
  return (
    <Group title={label}>
      <div className="flex flex-wrap gap-2">
        {zonesOf(options).map((zone) => (
          <Chip key={zone} selected={draft.zones.includes(zone)} onClick={() => update({ zones: toggleIn(draft.zones, zone) })}>
            {zone}
          </Chip>
        ))}
      </div>
      {empty("Leave all unselected for the whole floor.")}
    </Group>
  );
}

function RoleAssignment(props: StepProps) {
  const { draft, update, options } = props;
  switch (draft.role) {
    case "WAITER":
      return <WaiterTables {...props} />;
    case "KITCHEN":
      return (
        <Group title="Kitchen stations">
          <div className="flex flex-wrap gap-2">
            {options.stations.map((s) => (
              <Chip key={s.id} selected={draft.stationIds.includes(s.id)} onClick={() => update({ stationIds: toggleIn(draft.stationIds, s.id) })}>
                {s.name}
              </Chip>
            ))}
          </div>
          {empty("Leave all unselected to see every station.")}
        </Group>
      );
    case "RIDER":
      return (
        <Group title="Delivery rider profile">
          <select aria-label="Delivery rider profile" className={SELECT_CLASS} value={draft.riderCode ?? ""} onChange={(e) => update({ riderCode: e.target.value || null })}>
            <option value="">Link later</option>
            <option value="new">Create a rider profile from this employee (needs a phone)</option>
            {options.riders.map((r) => (
              <option key={r.riderCode} value={r.riderCode}>{r.name} ({r.riderCode})</option>
            ))}
          </select>
          {empty("The rider sees the deliveries assigned to this profile.")}
        </Group>
      );
    case "CLEANING":
      return <Zones {...props} label="Cleaning zones" />;
    case "RECEPTIONIST":
      return <Zones {...props} label="Seating zones" />;
    default:
      return empty(`${ROLE_LABELS[draft.role]} access is set by the permissions in the previous step.`);
  }
}

function Schedule({ draft, update }: StepProps) {
  const schedule = draft.schedule;
  const set = (patch: Partial<WorkSchedule>) => update({ schedule: { ...schedule!, ...patch } });
  return (
    <div className="space-y-3 rounded-2xl border border-zinc-200 p-3">
      <Group title="Shift (optional)">
        <select
          aria-label="Shift"
          className={SELECT_CLASS}
          value={schedule?.shift ?? ""}
          onChange={(e) => {
            const shift = e.target.value as ShiftKey;
            update({ schedule: shift ? { shift, start: SHIFT_PRESETS[shift].start, end: SHIFT_PRESETS[shift].end, days: schedule?.days ?? WEEK_DAYS.slice(0, 6) } : null });
          }}
        >
          <option value="">Not scheduled</option>
          {Object.entries(SHIFT_PRESETS).map(([key, preset]) => (
            <option key={key} value={key}>{preset.label}</option>
          ))}
        </select>
      </Group>
      {schedule && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Starts" type="time" value={schedule.start} onChange={(e) => set({ start: e.target.value })} />
            <Input label="Ends" type="time" value={schedule.end} onChange={(e) => set({ end: e.target.value })} />
          </div>
          <Group title="Working days">
            <div className="flex flex-wrap gap-2">
              {WEEK_DAYS.map((day) => (
                <Chip key={day} selected={schedule.days.includes(day)} onClick={() => set({ days: WEEK_DAYS.filter((d) => toggleIn(schedule.days, day).includes(d)) })}>
                  {day}
                </Chip>
              ))}
            </div>
            {empty("Unselected days are weekly holidays.")}
          </Group>
        </>
      )}
    </div>
  );
}

export function AssignmentStep(props: StepProps & { errors: Errors }) {
  return (
    <div className="space-y-5">
      <RoleAssignment {...props} />
      <Schedule {...props} />
      <FieldError message={props.errors.schedule} />
    </div>
  );
}
