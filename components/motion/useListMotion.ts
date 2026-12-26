"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { TIMING } from "@/lib/motion/timing";
import { playExit } from "./exitMotion";
import { motionOn } from "./motionStore";

const LIMIT = 40;

interface Snapshot {
  left: number;
  top: number;
  width: number;
  height: number;
  state: string | undefined;
}

const HIGHLIGHT = { boxShadow: "0 0 0 3px rgb(245 158 11 / 0.55)", backgroundColor: "rgb(245 158 11 / 0.12)" };

// Scripted rather than a class, so it never restarts the element's own CSS animation.
function flash(element: HTMLElement) {
  element.animate([HIGHLIGHT, { ...HIGHLIGHT, offset: 0.35 }, {}], { duration: TIMING.highlight, easing: "ease-out" });
}

const snapshot = (el: HTMLElement): Snapshot => ({
  left: el.offsetLeft,
  top: el.offsetTop,
  width: el.offsetWidth,
  height: el.offsetHeight,
  state: el.dataset.state,
});

/**
 * Animates the children of a list as records arrive, change, move and leave.
 * A change of `resetKey` (filter, page, view) swaps the list without effects.
 * Give a child `data-state` to highlight it when that value changes.
 */
export function useListMotion<T extends HTMLElement>(resetKey = ""): RefObject<T | null> {
  const ref = useRef<T>(null);
  const previous = useRef<{ key: string; items: Map<HTMLElement, Snapshot> } | null>(null);

  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) {
      previous.current = null;
      return;
    }
    const children = [...list.children].slice(0, LIMIT) as HTMLElement[];
    const items = new Map(children.map((el) => [el, snapshot(el)]));
    const before = previous.current;
    previous.current = { key: resetKey, items };
    if (!before || before.key !== resetKey || !motionOn() || document.hidden) return;
    // Nothing carried over means another page of records rather than new arrivals.
    if (before.items.size && items.size && ![...items.keys()].some((el) => before.items.has(el))) return;

    for (const [el, now] of items) {
      const was = before.items.get(el);
      if (!was) {
        flash(el);
        continue;
      }
      if (was.state !== now.state) flash(el);
      const x = was.left - now.left;
      const y = was.top - now.top;
      if ((x || y) && el.tagName !== "TR") {
        el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], {
          duration: TIMING.reposition,
          easing: "ease-out",
        });
      }
    }

    const origin = list.offsetParent?.getBoundingClientRect();
    if (!origin) return;
    for (const [el, was] of before.items) {
      // Table rows cannot be laid out on their own, so they leave without a copy.
      if (el.isConnected || el.tagName === "TR") continue;
      playExit(el, new DOMRect(origin.left + was.left, origin.top + was.top, was.width, was.height));
    }
  });

  return ref;
}
