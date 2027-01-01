"use client";

import { useEffect } from "react";
import type { UserRole } from "@prisma/client";
import { useConnectionStatus } from "@/components/realtime/hooks";
import { startAppWorker } from "@/lib/offline/app-update";
import { followLiveUpdates } from "@/lib/offline/connection";
import { finishSignOut } from "@/lib/offline/sign-out";
import { startSync } from "@/lib/offline/sync";

/** Keeps the sales on this device moving to the server while any staff page is open. */
export function OfflineRuntime({ userId, restaurantId, role }: { userId: string; restaurantId: string | null; role: UserRole }) {
  const live = useConnectionStatus();
  const supervisor = role === "OWNER" || role === "MANAGER";
  useEffect(() => followLiveUpdates(live), [live]);
  useEffect(() => { if (!finishSignOut()) startAppWorker(); }, []);
  useEffect(() => (restaurantId ? startSync({ restaurantId, userId, supervisor }) : undefined), [restaurantId, userId, supervisor]);
  return null;
}
