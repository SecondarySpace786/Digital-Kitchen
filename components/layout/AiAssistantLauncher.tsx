"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import { useFooterOverlap } from "@/components/layout/useFooterOverlap";

const FOOTER_GAP = 16;

/** Round button that expands on hover or keyboard focus and stays above the footer. */
export function AiAssistantLauncher({ onOpen }: { onOpen: () => void }) {
  const overlap = useFooterOverlap("[data-dashboard-footer]");
  // Riders press large buttons at the bottom of a phone, exactly where this one floats.
  if (usePathname().startsWith("/dashboard/rider")) return null;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Open AI Assistant"
      data-ai-launcher
      style={{
        bottom: `max(calc(env(safe-area-inset-bottom) + 1.25rem), ${overlap + FOOTER_GAP}px)`,
      }}
      className="group fixed right-[max(env(safe-area-inset-right),1.25rem)] z-30 inline-flex h-12 min-w-12 cursor-pointer items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 px-[13px] text-xs font-bold text-white shadow-lg shadow-zinc-950/25 transition-[bottom,box-shadow] duration-150 ease-out hover:shadow-xl hover:shadow-zinc-950/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 motion-reduce:transition-none"
    >
      <Sparkles className="motion-twinkle h-5 w-5 shrink-0" />
      <span className="grid grid-cols-[0fr] transition-[grid-template-columns] duration-300 ease-out group-hover:grid-cols-[1fr] group-focus-visible:grid-cols-[1fr] motion-reduce:transition-none">
        <span className="overflow-hidden">
          <span className="block translate-x-2 whitespace-nowrap pr-1 pl-2 opacity-0 transition-[opacity,translate] duration-300 ease-out group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 motion-reduce:transition-none">
            AI Assistant
          </span>
        </span>
      </span>
    </button>
  );
}
