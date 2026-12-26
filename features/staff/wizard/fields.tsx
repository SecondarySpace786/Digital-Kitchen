import React from "react";
import { cn } from "@/lib/utils";

export const SELECT_CLASS = "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-zinc-900";

export function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-semibold uppercase tracking-wide text-zinc-600">
      {children}
    </label>
  );
}

export function FieldError({ message }: { message?: string }) {
  return message ? <p role="alert" className="motion-enter text-xs font-medium text-rose-600">{message}</p> : null;
}

export function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className={cn("flex cursor-pointer items-center justify-between gap-3 py-1", disabled && "cursor-default opacity-60")}>
      <span className="min-w-0">
        <span className="block text-sm text-zinc-800">{label}</span>
        {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-amber-500/50", checked ? "bg-amber-600" : "bg-zinc-300")}>
        <span className={cn("absolute top-0.5 h-4 w-4 rounded-full bg-[#fff] transition-all", checked ? "left-4.5" : "left-0.5")} />
      </span>
    </label>
  );
}

/** A selectable pill, used for tables, zones, stations and days. */
export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
        selected ? "border-amber-600 bg-amber-50 text-amber-800" : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
      )}
    >
      {children}
    </button>
  );
}

export const toggleIn = (list: string[], value: string) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
