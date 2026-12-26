"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export interface TeamTab {
  id: string;
  label: string;
  content: React.ReactNode;
}

export function TeamTabs({ tabs }: { tabs: TeamTab[] }) {
  const [activeId, setActiveId] = useState(tabs[0]?.id);

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Team and roles" className="flex gap-2 overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={tab.id === activeId}
            onClick={() => setActiveId(tab.id)}
            className={cn(
              "inline-flex h-9 shrink-0 cursor-pointer items-center rounded-xl border px-4 text-xs font-semibold whitespace-nowrap transition-colors",
              tab.id === activeId ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-labelledby={`tab-${activeId}`}>
        {tabs.find((tab) => tab.id === activeId)?.content}
      </div>
    </div>
  );
}
