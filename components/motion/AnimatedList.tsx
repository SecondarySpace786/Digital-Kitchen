"use client";

import React from "react";
import { useListMotion } from "./useListMotion";

type AnimatedListProps = React.HTMLAttributes<HTMLElement> & {
  as?: "div" | "ul" | "ol" | "tbody";
  resetKey?: string;
};

/** A list whose records visibly arrive, change, move and leave. */
export function AnimatedList({ as = "div", resetKey, ...props }: AnimatedListProps) {
  const ref = useListMotion<HTMLElement>(resetKey);
  return React.createElement(as, { ...props, ref });
}
