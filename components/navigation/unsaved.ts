"use client";

import { useEffect, useId } from "react";

const dirtyForms = new Set<string>();
export const hasUnsaved = () => dirtyForms.size > 0;
/** For a page change that somebody already agreed to. */
export const forgetUnsaved = () => dirtyForms.clear();
const MESSAGE = "You have unsaved changes. Leave without saving?";

/** Marks a form as holding unsaved edits while `dirty` is true. */
export function useUnsaved(dirty: boolean) {
  const id = useId();
  useEffect(() => {
    if (!dirty) return;
    dirtyForms.add(id);
    return () => void dirtyForms.delete(id);
  }, [dirty, id]);
}

/** True when nothing would be lost, or the person agrees to lose it. */
export const mayLeave = (href: string) =>
  dirtyForms.size === 0 ||
  new URL(href, window.location.href).pathname === window.location.pathname ||
  window.confirm(MESSAGE);

/** Asks before a link or a page reload discards unsaved edits. */
export function useUnsavedGuard() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target || link.download || mayLeave(link.href)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onUnload = (event: BeforeUnloadEvent) => {
      if (dirtyForms.size > 0) event.preventDefault();
    };
    // On the window, ahead of the router and the page loader.
    window.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, []);
}
