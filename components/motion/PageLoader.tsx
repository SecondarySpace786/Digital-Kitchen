"use client";

import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { navIcon } from "@/components/layout/nav-icons";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { findActiveNavHref, trailOf } from "@/lib/nav-match";
import type { NavEntry } from "@/lib/navigation/items";
import { beginLoad, type LoaderRun } from "@/lib/motion/loader";
import { motionOn } from "./motionStore";
import { LOADER_DONE_EVENT } from "./tween";

const SETTLE_MS = 3000;

const rootOf = (items: NavEntry[], path: string) => trailOf(findActiveNavHref(path, items), items)[0]?.href;

/** Moving between the tabs of one page keeps the page in place. */
const sameScreen = (items: NavEntry[], from: string, to: string) => {
  const root = rootOf(items, from);
  return !!root && root === rootOf(items, to);
};

/** The destination of a plain left click on a dashboard link, if any. */
function clickedPage(event: MouseEvent) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const link = (event.target as Element).closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement) || link.target || link.origin !== location.origin) return null;
  return /^\/(dashboard|admin)(\/|$)/.test(link.pathname) && link.pathname !== location.pathname
    ? link.pathname + link.search
    : null;
}

/**
 * Covers the content area with the destination's icon while its route loads.
 * It plays on first load and on page changes only, never for data updates.
 */
export function PageLoader() {
  const { items } = useNavigation();
  const pathname = usePathname();
  const [run, setRun] = useState<LoaderRun>({ id: 0, path: pathname, active: true });
  const [seen, setSeen] = useState(pathname);
  const overlay = useRef<HTMLDivElement>(null);
  if (seen !== pathname) {
    setSeen(pathname);
    setRun((current) => (current.path.split("?")[0] === pathname || sameScreen(items, seen, pathname) ? current : beginLoad(current, pathname)));
  }

  const finish = useCallback(() => setRun((current) => ({ ...current, active: false })), []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const path = clickedPage(event);
      if (path && !sameScreen(items, location.pathname + location.search, path)) setRun((current) => beginLoad(current, path));
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && finish();
    document.addEventListener("click", onClick, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [finish, items]);

  useEffect(() => {
    if (!run.active) {
      window.dispatchEvent(new Event(LOADER_DONE_EVENT));
      // Entrance delays apply to the first showing only, not to items arriving later.
      const content = document.querySelector("[data-page-content]");
      const settle = setTimeout(() => content?.setAttribute("data-settled", ""), SETTLE_MS);
      return () => {
        clearTimeout(settle);
        content?.removeAttribute("data-settled");
      };
    }
    // The CSS animation sets the duration; with no animation there is nothing to wait for.
    const animation = overlay.current?.getAnimations()[0];
    let current = true;
    const done = () => current && finish();
    if (!animation || !motionOn("loader")) queueMicrotask(done);
    else animation.finished.then(done, () => {});
    return () => {
      current = false;
    };
  }, [run, finish]);

  const page = findActiveNavHref(run.path, items);
  if (!run.active || !page) return null;

  return (
    <div
      key={run.id}
      ref={overlay}
      data-page-loader={run.id === 0 ? "boot" : "navigate"}
      role="status"
      aria-label={`Loading ${page.label}`}
      onPointerDown={finish}
      className="motion-loader absolute inset-0 z-20 bg-[var(--background)]"
    >
      <div className="sticky top-16 flex h-[calc(100dvh-4rem)] flex-col items-center justify-center gap-4">
        <div className="motion-loader-ring relative flex h-36 w-36 items-center justify-center">
          <span className="motion-loader-wave" />
          <span className="motion-loader-wave" />
          <span className="motion-loader-icon text-amber-600" data-loader={page.loader ?? "breathe"}>
            {createElement(navIcon(page.icon), { className: "h-16 w-16" })}
          </span>
        </div>
        <p className="mt-2 text-base font-semibold text-zinc-900">{page.label}</p>
        <span className="motion-dots text-amber-600" aria-hidden>
          <i />
          <i />
          <i />
        </span>
      </div>
    </div>
  );
}
