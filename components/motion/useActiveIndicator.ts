"use client";

import { useLayoutEffect, useRef, useState } from "react";

export interface IndicatorBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Position of the selected child, for an indicator that slides between items.
 * The container must be the nearest positioned ancestor of the items.
 */
export function useActiveIndicator<T extends HTMLElement>(
  selector = '[aria-selected="true"], [aria-current="page"], [aria-pressed="true"]',
) {
  const ref = useRef<T>(null);
  const [box, setBox] = useState<IndicatorBox | null>(null);

  useLayoutEffect(() => {
    const container = ref.current;
    if (!container) return;
    const measure = () => {
      const active = container.querySelector<HTMLElement>(selector);
      const next = active?.offsetHeight
        ? { left: active.offsetLeft, top: active.offsetTop, width: active.offsetWidth, height: active.offsetHeight }
        : null;
      setBox((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  });

  return [ref, box] as const;
}
