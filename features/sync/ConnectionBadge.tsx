"use client";

import React from "react";
import { Loader2, ServerCrash, Wifi, WifiOff } from "lucide-react";
import type { Reach } from "@/lib/offline/connection";
import { cn } from "@/lib/utils";
import { useConnection } from "./hooks";

export const REACH: Record<Reach, { label: string; help: string; tone: string; dot: string; icon: typeof Wifi }> = {
  CHECKING: { label: "Connecting", help: "Checking the connection to the server.", tone: "text-zinc-500", dot: "bg-zinc-400", icon: Loader2 },
  ONLINE: { label: "Online", help: "The server answers normally.", tone: "text-emerald-700 dark:text-emerald-400", dot: "bg-emerald-500", icon: Wifi },
  SLOW: { label: "Slow", help: "The server answers, but slowly.", tone: "text-amber-700 dark:text-amber-400", dot: "bg-amber-500", icon: Wifi },
  OFFLINE: { label: "Offline", help: "This device has no network.", tone: "text-rose-700 dark:text-rose-400", dot: "bg-rose-500", icon: WifiOff },
  SERVER_DOWN: { label: "Server unreachable", help: "The network works, but the server does not answer.", tone: "text-rose-700 dark:text-rose-400", dot: "bg-rose-500", icon: ServerCrash },
};

export function ConnectionBadge() {
  const { label, help, tone, icon: Icon } = REACH[useConnection().reach];
  return (
    <span role="status" title={help} className={cn("inline-flex items-center gap-1 font-semibold", tone)}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      <span>{label}</span>
    </span>
  );
}
