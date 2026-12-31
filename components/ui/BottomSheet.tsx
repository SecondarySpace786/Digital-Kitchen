"use client";

import React, { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { exitMotion } from "@/components/motion/exitMotion";
import { cn } from "@/lib/utils";

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex="0"]';

export interface SheetProps {
  title: React.ReactNode; eyebrow?: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode;
  /** For tables and other wide content. */
  wide?: boolean;
}

/** A dialog that rises from the bottom on phones and sits centred on larger screens. */
export function BottomSheet({ title, eyebrow, onClose, children, footer, closeLabel = "Close", dir, wide }: SheetProps & { closeLabel?: string; dir?: "ltr" | "rtl" }) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    box.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
      if (event.key !== "Tab" || !box.current) return;
      const stops = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const edge = event.shiftKey ? stops[0] : stops.at(-1);
      if (document.activeElement !== edge && document.activeElement !== box.current) return;
      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = scroll;
      opener?.focus?.();
    };
  }, []);

  return (
    <div
      ref={exitMotion}
      dir={dir}
      className="motion-overlay fixed inset-0 z-50 flex items-end justify-center bg-zinc-950/50 sm:items-center sm:p-4"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn("flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl outline-none sm:rounded-3xl", wide ? "max-w-4xl" : "max-w-lg")}
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0">
            {eyebrow && <p className="text-xs font-bold uppercase tracking-wider text-amber-700">{eyebrow}</p>}
            <h2 id={titleId} className="break-words text-lg font-bold text-zinc-900">{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={closeLabel} className="shrink-0 rounded-xl p-2 text-zinc-500 hover:bg-zinc-100 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <div className="border-t border-zinc-100 px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}
