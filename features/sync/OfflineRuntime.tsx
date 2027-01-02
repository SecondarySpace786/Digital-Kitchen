"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import type { UserRole } from "@prisma/client";
import { useConnectionStatus } from "@/components/realtime/hooks";
import { startAppWorker } from "@/lib/offline/app-update";
import { followLiveUpdates } from "@/lib/offline/connection";
import { finishSignOut } from "@/lib/offline/sign-out";
import { startSync } from "@/lib/offline/sync";
import { useMode } from "@/features/local-network/hooks";
import { localAddress, localViewOf } from "@/features/local-network/views";
import { keepHub } from "@/lib/local-hub/browser";
import { followSales } from "@/lib/local-hub/sales";

/** Keeps the sales on this device moving to the server while any staff page is open. */
export function OfflineRuntime({ userId, restaurantId, role }: { userId: string; restaurantId: string | null; role: UserRole }) {
  const live = useConnectionStatus();
  const supervisor = role === "OWNER" || role === "MANAGER";
  useEffect(() => followLiveUpdates(live), [live]);
  useEffect(() => { if (!finishSignOut()) startAppWorker(); }, []);
  useEffect(() => (restaurantId ? startSync({ restaurantId, userId, supervisor }) : undefined), [restaurantId, userId, supervisor]);
  useEffect(() => (restaurantId ? keepHub(true) : undefined), [restaurantId, userId]);
  useEffect(() => (restaurantId ? followSales() : undefined), [restaurantId, userId]);
  // The kitchen, the waiters and the floor go on working on the Local Hub without anybody pressing a button.
  const mode = useMode();
  const path = usePathname();
  useEffect(() => {
    const view = mode === "LOCAL" && restaurantId ? localViewOf(path) : null;
    if (view) window.location.replace(localAddress(view, path));
  }, [mode, path, restaurantId]);
  return null;
}
