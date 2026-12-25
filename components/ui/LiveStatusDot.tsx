import React from "react";
import { cn } from "@/lib/utils";

/** Solid green dot with a soft expanding ring. Set the dot size through className. */
export function LiveStatusDot({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("relative inline-flex h-2 w-2 shrink-0", className)}>
      <span className="absolute inset-0 animate-live-ping rounded-full bg-emerald-500 motion-reduce:hidden" />
      <span className="relative h-full w-full rounded-full bg-emerald-500" />
    </span>
  );
}
