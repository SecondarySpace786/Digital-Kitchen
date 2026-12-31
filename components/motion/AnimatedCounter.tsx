"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { interpolateStat } from "@/lib/motion/number";
import { TIMING } from "@/lib/motion/timing";
import { motionOn } from "./motionStore";
import { afterLoader, tween, whenVisible } from "./tween";

/** Counts a statistic up on first view, then from its previous value on change. */
export function AnimatedCounter({ value, className }: { value: string | number; className?: string }) {
  const text = String(value);
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<string | null>(null);
  const introduced = useRef(false);

  // Runs on unmount and when the router hides the page, so a revisit counts again.
  useLayoutEffect(
    () => () => {
      introduced.current = false;
    },
    [],
  );

  useLayoutEffect(() => {
    // Only the node's value changes, so React keeps owning the node itself.
    const node = ref.current?.firstChild;
    if (!node) return;
    const show = (next: string) => {
      node.nodeValue = next;
      shown.current = next;
    };
    const from = introduced.current ? shown.current ?? "" : "";
    if (from === text || document.hidden || !motionOn("counters")) {
      introduced.current = true;
      return show(text);
    }
    const isUpdate = introduced.current;
    const count = () =>
      tween(isUpdate ? TIMING.counterUpdate : TIMING.counterIntro, (progress) => {
        introduced.current = true;
        show(interpolateStat(from, text, progress));
      });
    show(interpolateStat(from, text, 0));
    return isUpdate ? count() : afterLoader(() => whenVisible(node.parentElement!, count));
  }, [text]);

  // A figure that has not been scrolled to yet still waits at zero. Paper must show the real one.
  useEffect(() => {
    const finish = () => {
      const node = ref.current?.firstChild;
      if (node) node.nodeValue = shown.current = text;
      introduced.current = true;
    };
    window.addEventListener("beforeprint", finish);
    return () => window.removeEventListener("beforeprint", finish);
  }, [text]);

  return (
    <span ref={ref} className={className ? `tabular-nums ${className}` : "tabular-nums"}>
      {text}
    </span>
  );
}
