"use client";

import React, { createContext, useContext, useState } from "react";
import { useUnsaved } from "@/components/navigation/unsaved";

const MarkCleanContext = createContext<() => void>(() => {});

/** Forms call this after a successful save, so the saved values load without a warning. */
export const useMarkFormClean = () => useContext(MarkCleanContext);

/**
 * Reloads a form when its record changes elsewhere. A form with unsaved edits is
 * left alone, and its owner decides when to load the newer values.
 */
export function LiveFormBoundary({
  revision,
  children,
}: {
  revision: string;
  children: React.ReactNode;
}) {
  const [applied, setApplied] = useState(revision);
  const [dirty, setDirty] = useState(false);
  useUnsaved(dirty);

  if (!dirty && applied !== revision) setApplied(revision);

  const loadLatest = () => {
    setDirty(false);
    setApplied(revision);
  };
  const touch = () => setDirty(true);

  return (
    <MarkCleanContext value={() => setDirty(false)}>
      {dirty && applied !== revision && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
          <span>These settings were changed elsewhere. Your edits are still here.</span>
          <button type="button" onClick={loadLatest} className="shrink-0 cursor-pointer font-semibold underline">
            Discard mine and load latest
          </button>
        </div>
      )}
      <div
        key={applied}
        onChange={touch}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button:not([type="submit"])')) touch();
        }}
      >
        {children}
      </div>
    </MarkCleanContext>
  );
}
