"use client";

import { useCallback, useEffect, useState } from "react";
import { useLiveData } from "@/components/realtime/hooks";
import type { CartEntry } from "@/lib/cx/cart";
import { TOPICS } from "@/lib/realtime/topics";
import type { GroupAction } from "@/lib/validations/guest";
import type { getGroup } from "@/services/cx/group.service";
import { useGuest } from "./guest-context";

type Loaded = Awaited<ReturnType<typeof getGroup>>;
export type GroupCartLine = Extract<Loaded, { cartTotal: number }>["cart"][number];
export interface Group {
  enabled: boolean;
  joinRule: string;
  hasGroup?: boolean;
  me: { id: string; name: string; isOrganizer: boolean; status: string } | null;
  participants: { id: string; name: string; isOrganizer: boolean; status: string }[];
  cart: GroupCartLine[];
}

const itemOf = (entry: CartEntry) => ({
  menuItemId: entry.menuItemId, comboDealId: entry.comboDealId, quantity: entry.quantity,
  variantId: entry.variantId, modifierIds: entry.modifierIds, notes: entry.notes,
});

/** The shared order at this table. `inGroup` is true once this guest is let in. */
export function useGroup() {
  const { api, data } = useGuest();
  const { groupOrderingEnabled } = data.cx;
  const [group, setGroup] = useState<Group | null>(null);

  const load = useCallback(async () => {
    if (!groupOrderingEnabled) return setGroup(null);
    const fresh = await api<Group>("/group").catch(() => null);
    if (fresh) setGroup(fresh);
  }, [api, groupOrderingEnabled]);

  const reload = useLiveData(TOPICS.guestGroup, load);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, data.access]);

  const act = useCallback(
    async <T,>(action: GroupAction): Promise<T> => {
      try {
        return await api<T>("/group", "POST", action);
      } finally {
        await reload();
      }
    },
    [api, reload],
  );

  return {
    group, act, reload,
    inGroup: groupOrderingEnabled && group?.me?.status === "ACTIVE",
    addToGroup: (entry: CartEntry, isShared = false, sharedWith: string[] = []) => act({ action: "add", item: itemOf(entry), isShared, sharedWith }),
  };
}
export type GroupState = ReturnType<typeof useGroup>;
