"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { useActiveIndicator } from "./useActiveIndicator";

/**
 * A row of choices whose selected background slides between them. Items mark
 * selection with aria-selected, aria-current or aria-pressed, and drop their own
 * background with `group-data-[sliding]/tabs:bg-transparent`.
 */
export function SlidingTabs({
  indicatorClassName,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { indicatorClassName: string }) {
  const [ref, box] = useActiveIndicator<HTMLDivElement>();
  return (
    <div {...props} ref={ref} data-sliding={box ? "" : undefined} className={cn("group/tabs relative", className)}>
      {box && (
        <span
          aria-hidden
          className={cn("motion-indicator absolute top-0 left-0 !m-0", indicatorClassName)}
          style={{ translate: `${box.left}px ${box.top}px`, width: box.width, height: box.height }}
        />
      )}
      {children}
    </div>
  );
}
