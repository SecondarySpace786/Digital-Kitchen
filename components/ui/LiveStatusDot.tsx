import React from "react";
import type { ConnectionStatus } from "@/lib/realtime/connection";
import { cn } from "@/lib/utils";

const STYLES: Record<ConnectionStatus, { color: string; pulses: boolean; label: string }> = {
  connected: { color: "bg-emerald-500", pulses: true, label: "Live workspace" },
  connecting: { color: "bg-orange-500", pulses: true, label: "Connecting" },
  reconnecting: { color: "bg-orange-500", pulses: true, label: "Reconnecting" },
  disconnected: { color: "bg-rose-500", pulses: false, label: "Disconnected" },
  offline: { color: "bg-zinc-400", pulses: false, label: "Offline" },
};

export const connectionLabel = (status: ConnectionStatus) => STYLES[status].label;

export function LiveStatusDot({
  status,
  className,
}: {
  status: ConnectionStatus;
  className?: string;
}) {
  const { color, pulses, label } = STYLES[status];
  return (
    <span title={label} className={cn("relative inline-flex h-2 w-2 shrink-0", className)}>
      {pulses && (
        <span
          className={cn("absolute inset-0 animate-live-ping rounded-full motion-reduce:hidden", color)}
        />
      )}
      <span className={cn("relative h-full w-full rounded-full", color)} />
    </span>
  );
}
