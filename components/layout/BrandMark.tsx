import { cn } from "@/lib/utils";

/**
 * TableOS mark: a round table seen from above with a saffron place setting.
 * Drawn in currentColor so it adapts to light and dark rails.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("h-8 w-8", className)}
      aria-hidden="true"
      fill="none"
    >
      <rect width="32" height="32" rx="9" fill="var(--color-amber-400)" />
      <circle cx="16" cy="16" r="7.5" stroke="var(--color-zinc-950)" strokeWidth="2.25" />
      <circle cx="16" cy="16" r="2.25" fill="var(--color-zinc-950)" />
      <path d="M16 3.5v3.25M16 25.25v3.25M3.5 16h3.25M25.25 16h3.25" stroke="var(--color-zinc-950)" strokeWidth="2.25" strokeLinecap="round" />
    </svg>
  );
}

export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display text-[19px] leading-none font-semibold tracking-tight", className)}>
      TableOS
    </span>
  );
}
