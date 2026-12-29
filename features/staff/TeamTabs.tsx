"use client";

import { cn } from "@/lib/utils";
import { useUrlParam } from "@/components/navigation/useUrlParam";
import { SlidingTabs } from "@/components/motion/SlidingTabs";

export interface TeamTab {
  id: string;
  label: string;
  content: React.ReactNode;
}

export function TeamTabs({ tabs }: { tabs: TeamTab[] }) {
  const [activeId, setActiveId] = useUrlParam("tab", tabs[0]?.id ?? "", tabs.map((tab) => tab.id));

  return (
    <div className="space-y-4">
      <SlidingTabs role="tablist" aria-label="Team and roles" className="flex gap-2 overflow-x-auto" indicatorClassName="rounded-xl bg-zinc-900">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={tab.id === activeId}
            onClick={() => setActiveId(tab.id)}
            className={cn(
              "relative inline-flex h-9 shrink-0 cursor-pointer items-center rounded-xl border px-4 text-xs font-semibold whitespace-nowrap transition-colors",
              tab.id === activeId ? "border-zinc-900 bg-zinc-900 text-white group-data-[sliding]/tabs:bg-transparent" : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
            )}
          >
            {tab.label}
          </button>
        ))}
      </SlidingTabs>
      <div key={activeId} role="tabpanel" aria-labelledby={`tab-${activeId}`} className="motion-fade-in">
        {tabs.find((tab) => tab.id === activeId)?.content}
      </div>
    </div>
  );
}
