"use client";

import React, { useEffect } from "react";
import { cn } from "@/lib/utils";

interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

const DESKTOP_QUERY = "(min-width: 64rem)";

export function MobileDrawer({ open, onClose, children }: MobileDrawerProps) {
  useEffect(() => {
    if (!open) return;

    const desktop = window.matchMedia(DESKTOP_QUERY);
    const closeOnDesktop = () => desktop.matches && onClose();
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    desktop.addEventListener("change", closeOnDesktop);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
      desktop.removeEventListener("change", closeOnDesktop);
    };
  }, [open, onClose]);

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex lg:hidden",
        // Visibility transitions only on close, so the drawer is focusable as soon as it opens.
        open ? "visible" : "invisible transition-[visibility] duration-300"
      )}
    >
      <div
        className={cn(
          "fixed inset-0 bg-zinc-950/45 backdrop-blur-xs transition-opacity duration-300",
          open ? "opacity-100" : "opacity-0"
        )}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label="Navigation drawer"
        data-drawer-open={open}
        className={cn(
          "relative z-10 h-full w-72 max-w-[85vw] shadow-2xl transition-transform duration-300 ease-out",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {children}
      </aside>
    </div>
  );
}
