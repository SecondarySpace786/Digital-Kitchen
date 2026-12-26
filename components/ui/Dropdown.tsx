"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { exitMotion } from "@/components/motion/exitMotion";

export interface DropdownItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Renders a divider above this item. */
  separatorBefore?: boolean;
  hint?: string;
}

export interface DropdownProps {
  trigger: React.ReactNode;
  items: DropdownItem[];
  align?: "left" | "right";
  className?: string;
  /** Content shown above the items, e.g. the signed-in user. */
  header?: React.ReactNode;
}

export function Dropdown({
  trigger,
  items,
  align = "right",
  className,
  header,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const enabledOptions = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []
    );

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeys = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const options = enabledOptions();
      if (options.length === 0) return;
      event.preventDefault();
      const index = options.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      options[(index + step + options.length) % options.length]?.focus();
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeys);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeys);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      <div
        role="button"
        tabIndex={0}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(event) => {
          if (["Enter", " ", "ArrowDown"].includes(event.key)) {
            event.preventDefault();
            setOpen(true);
            requestAnimationFrame(() => enabledOptions()[0]?.focus());
          }
        }}
        className="cursor-pointer rounded-xl"
      >
        {trigger}
      </div>

      {open && (
        <div
          ref={(node) => {
            menuRef.current = node;
            return exitMotion(node);
          }}
          role="menu"
          className={cn(
            "absolute z-40 mt-2 min-w-56 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-lg animate-pop-in",
            align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left"
          )}
        >
          {header && (
            <div className="mb-1 border-b border-zinc-100 px-2.5 pt-1.5 pb-2.5">{header}</div>
          )}
          {items.map((item) => (
            <React.Fragment key={item.id}>
              {item.separatorBefore && (
                <div className="my-1 border-t border-zinc-100" role="separator" />
              )}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
                  item.danger
                    ? "text-rose-600 hover:bg-rose-50 focus-visible:bg-rose-50 dark:hover:bg-rose-950/40"
                    : "text-zinc-700 hover:bg-zinc-100 focus-visible:bg-zinc-100"
                )}
              >
                {item.icon && <span className="shrink-0">{item.icon}</span>}
                <span className="flex-1 truncate">{item.label}</span>
                {item.hint && <span className="shrink-0 text-[11px] text-zinc-400">{item.hint}</span>}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
