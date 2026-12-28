"use client";

import React from "react";
import { Bike, Briefcase, CalendarCheck, Calculator, ChefHat, ConciergeBell, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { defaultScope } from "@/lib/access";
import { PERMISSION_DEFINITIONS, resolveEffectivePermissions, ROLE_LABELS, type PermissionKey } from "@/lib/rbac";
import { cn } from "@/lib/utils";
import { STAFF_ROLES } from "@/lib/validations/employee";
import type { TeamRole } from "../team";
import { Toggle } from "./fields";
import type { Draft, StaffRoleKey, Update } from "./draft";

const ROLE_CARDS: Record<StaffRoleKey, { icon: typeof Briefcase; text: string }> = {
  MANAGER: { icon: Briefcase, text: "Runs daily operations and the team." },
  KITCHEN: { icon: ChefHat, text: "Cooks tickets at kitchen stations." },
  WAITER: { icon: ConciergeBell, text: "Serves assigned tables and orders." },
  CASHIER: { icon: Wallet, text: "Settles bills and prints receipts." },
  RIDER: { icon: Bike, text: "Delivers and collects payment." },
  RECEPTIONIST: { icon: CalendarCheck, text: "Handles bookings and the waitlist." },
  CLEANING: { icon: Sparkles, text: "Turns tables around." },
  ACCOUNTANT: { icon: Calculator, text: "Keeps the books and pays the bills." },
};

const CATEGORIES = [...new Set(PERMISSION_DEFINITIONS.map((p) => p.category))];
const words = (value: string) => value.toLowerCase().replaceAll("_", " ");

export function RoleStep({ draft, update, roles, isOwner }: { draft: Draft; update: Update; roles: TeamRole[]; isOwner: boolean }) {
  const custom = roles.find((r) => r.id === draft.customRoleId);
  const defaults = resolveEffectivePermissions(draft.role, custom?.permissions);
  const effective = { ...defaults, ...draft.permissionOverrides };
  const choose = (role: StaffRoleKey, customRoleId: string | null) =>
    update({ role, customRoleId, permissionOverrides: {}, tableIds: [], zones: [], stationIds: [], riderCode: null });

  /** Only differences from the role are stored, so later role changes still apply. */
  const toggle = (key: PermissionKey, next: boolean) => {
    const overrides = { ...draft.permissionOverrides };
    if (next === !!defaults[key]) delete overrides[key];
    else overrides[key] = next;
    update({ permissionOverrides: overrides });
  };

  const card = (key: string, selected: boolean, Icon: typeof Briefcase, title: string, text: string, onClick: () => void) => (
    <button key={key} type="button" aria-pressed={selected} onClick={onClick} className={cn("flex cursor-pointer items-start gap-3 rounded-2xl border p-3 text-left transition-colors", selected ? "border-amber-600 bg-amber-50" : "border-zinc-200 bg-white hover:bg-zinc-50")}>
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", selected ? "text-amber-700" : "text-zinc-500")} />
      <span>
        <span className="block text-sm font-bold text-zinc-900">{title}</span>
        <span className="block text-xs text-zinc-500">{text}</span>
      </span>
    </button>
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {STAFF_ROLES.filter((role) => isOwner || (role !== "MANAGER" && role !== "ACCOUNTANT")).map((role) =>
          card(role, !custom && draft.role === role, ROLE_CARDS[role].icon, ROLE_LABELS[role], ROLE_CARDS[role].text, () => choose(role, null))
        )}
        {isOwner &&
          roles.map((r) =>
            card(r.id, draft.customRoleId === r.id, ShieldCheck, r.name, `Custom role based on ${ROLE_LABELS[r.baseRole]}`, () => choose(r.baseRole as StaffRoleKey, r.id))
          )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-zinc-600">
          Data visibility: <span className="font-semibold text-zinc-900">{words(custom?.scope ?? defaultScope(draft.role))}</span>
          {Object.keys(draft.permissionOverrides).length > 0 && ` · ${Object.keys(draft.permissionOverrides).length} custom change(s)`}
        </p>
        <Button size="sm" variant="outline" disabled={!Object.keys(draft.permissionOverrides).length} onClick={() => update({ permissionOverrides: {} })}>
          Reset to role defaults
        </Button>
      </div>
      {!isOwner && <p className="text-xs text-zinc-500">Only the owner can change permissions.</p>}

      <div className="grid gap-3 lg:grid-cols-2">
        {CATEGORIES.map((category) => (
          <fieldset key={category} className="rounded-2xl border border-zinc-200 p-3">
            <legend className="px-1 text-sm font-bold text-zinc-900">{category}</legend>
            {PERMISSION_DEFINITIONS.filter((p) => p.category === category).map((p) => (
              <Toggle key={p.key} label={p.label} hint={p.description} checked={!!effective[p.key]} disabled={!isOwner} onChange={(next) => toggle(p.key, next)} />
            ))}
          </fieldset>
        ))}
      </div>
    </div>
  );
}
