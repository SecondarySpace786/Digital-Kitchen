"use client";

import React, { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { updateNow, updateState, watchUpdate, type UpdateState } from "@/lib/offline/app-update";

export const useUpdateState = () => useSyncExternalStore<UpdateState>(watchUpdate, updateState, () => "CURRENT");

/** Offers a new version. It never reloads by itself: someone may be in the middle of an order. */
export function AppUpdateNotice() {
  const { toast } = useToast();
  const state = useUpdateState();
  const [later, setLater] = useState<UpdateState | null>(null);
  if (state === "CURRENT" || state === later) return null;
  const update = () => { if (!updateNow()) toast({ variant: "info", title: "Sales are being sent. Try again in a moment." }); };
  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">
      <span>{state === "CHANGED" ? "TableOS was updated in another tab. Reload this one when you are ready." : "A new version of TableOS is ready. Your cart and waiting sales are kept."}</span>
      <span className="flex gap-2">
        <Button size="sm" variant="secondary" isLoading={state === "UPDATING"} onClick={update}>{state === "CHANGED" ? "Reload" : "Update now"}</Button>
        {state !== "UPDATING" && <Button size="sm" variant="outline" onClick={() => setLater(state)}>Later</Button>}
      </span>
    </div>
  );
}
