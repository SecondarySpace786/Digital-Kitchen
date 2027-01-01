"use client";

import React from "react";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { PosWorkspace } from "@/features/pos/PosWorkspace";
import { useTillCopy } from "./useTillCopy";

/** The same till, opened from what this device saved while it was online. */
export function OfflineTill() {
  const { loaded, till } = useTillCopy();
  if (!loaded) return <div className="p-6"><PageSkeleton /></div>;
  if (!till) {
    return (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-xl font-bold">The Point of Sale is not on this device</h1>
        <p className="mt-2 text-sm text-zinc-600">Sign in and open the Point of Sale once while online. After that it also opens without a connection.</p>
        <a href="/offline" className="mt-5 inline-flex h-10 items-center rounded-xl bg-zinc-900 px-4 text-xs font-semibold text-white">Back</a>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-[120rem] px-3 pt-3 pb-4 sm:px-6">
      <p className="mb-2 text-xs text-zinc-500">{till.restaurantName}</p>
      <PosWorkspace initialData={till.data} copiedAt={till.savedAt} />
    </main>
  );
}
