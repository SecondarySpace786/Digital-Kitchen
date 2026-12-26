"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { useLiveData } from "@/components/realtime/hooks";
import { ROLE_LABELS } from "@/lib/rbac";
import type { Topic } from "@/lib/realtime/topics";
import { TOPICS } from "@/lib/realtime/topics";

interface LiveStaffRow {
  id: string;
  name: string;
  role: keyof typeof ROLE_LABELS;
  customRoleName: string | null;
  isActive: boolean;
  onShift: boolean;
  durationMinutes: number | null;
  assignment: string;
}

const LIVE_TOPICS: Topic[] = [...TOPICS.staff, "Table"];

/** Who is working right now and what they are responsible for. */
export function LiveTeamPanel() {
  const [staff, setStaff] = useState<LiveStaffRow[] | null>(null);

  const load = async () => {
    const res = await fetch("/api/staff/live", { cache: "no-store" });
    if (res.ok) setStaff((await res.json()).staff);
  };
  const refresh = useLiveData(LIVE_TOPICS, load);
  // Loads once even when the live connection is unavailable.
  useState(() => {
    if (typeof window !== "undefined") void refresh();
  });

  if (!staff) return <div className="h-32 animate-pulse rounded-xl border border-zinc-200 bg-white" />;
  const working = staff.filter((s) => s.isActive).sort((a, b) => Number(b.onShift) - Number(a.onShift));

  return (
    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {working.map((member) => (
        <li key={member.id} className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-bold text-zinc-900">{member.name}</p>
              <p className="text-xs text-zinc-500">{member.customRoleName ?? ROLE_LABELS[member.role]}</p>
            </div>
            <Badge variant={member.onShift ? "success" : "neutral"}>
              {member.onShift && member.durationMinutes !== null
                ? `On shift ${Math.floor(member.durationMinutes / 60)}h ${member.durationMinutes % 60}m`
                : "Off shift"}
            </Badge>
          </div>
          <p className="mt-2 text-sm text-zinc-600">{member.assignment}</p>
        </li>
      ))}
    </ul>
  );
}
