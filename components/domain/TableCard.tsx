import React from "react";
import { Users, BellRing, QrCode } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

export interface TableCardProps {
  number: string;
  name?: string | null;
  capacity: number;
  zone: string;
  status: "AVAILABLE" | "OCCUPIED" | "RESERVED" | "NEEDS_CLEANING";
  assignedWaiterName?: string | null;
  needsAssistance?: boolean;
  onClick?: () => void;
  className?: string;
}

const tableStatusConfig: Record<
  TableCardProps["status"],
  { label: string; variant: "success" | "warning" | "info" | "neutral" }
> = {
  AVAILABLE: { label: "Available", variant: "success" },
  OCCUPIED: { label: "Occupied", variant: "warning" },
  RESERVED: { label: "Reserved", variant: "info" },
  NEEDS_CLEANING: { label: "Cleaning", variant: "neutral" },
};

export function TableCard({
  number,
  name,
  capacity,
  zone,
  status,
  assignedWaiterName,
  needsAssistance = false,
  onClick,
  className,
}: TableCardProps) {
  const config = tableStatusConfig[status];

  return (
    <div
      onClick={onClick}
      className={cn(
        "relative rounded-2xl border bg-white p-4 shadow-xs transition-all",
        needsAssistance
          ? "border-rose-400 ring-2 ring-rose-500/20"
          : "border-zinc-200 hover:border-zinc-300",
        onClick && "cursor-pointer",
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-base font-bold text-zinc-900">
              {number}
            </span>
            {needsAssistance && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white animate-pulse motion-pop">
                <BellRing className="h-3 w-3" />
                Help
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">
            {name ? `${name} · ${zone}` : zone}
          </p>
        </div>
        <Badge variant={config.variant}>{config.label}</Badge>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs text-zinc-600">
        <span className="inline-flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-zinc-400" />
          {capacity} seats
        </span>
        <span className="inline-flex items-center gap-1 text-zinc-500 truncate max-w-28">
          <QrCode className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
          {assignedWaiterName ?? "Unassigned"}
        </span>
      </div>
    </div>
  );
}
