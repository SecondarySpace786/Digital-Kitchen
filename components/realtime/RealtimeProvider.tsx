"use client";

import React, { createContext, useState } from "react";
import { createLiveConnection, type LiveConnection } from "@/lib/realtime/connection";

export const RealtimeContext = createContext<LiveConnection | null>(null);

export function RealtimeProvider({
  url = "/api/realtime",
  closeWhenHidden,
  children,
}: {
  url?: string;
  closeWhenHidden?: boolean;
  children: React.ReactNode;
}) {
  const [connection] = useState(() => createLiveConnection(url, { closeWhenHidden }));
  return <RealtimeContext value={connection}>{children}</RealtimeContext>;
}
