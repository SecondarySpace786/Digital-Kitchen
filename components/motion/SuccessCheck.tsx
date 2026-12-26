import { cn } from "@/lib/utils";

/** A green circle that appears, then draws its checkmark. */
export function SuccessCheck({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 52 52" aria-hidden className={cn("motion-success h-14 w-14 shrink-0", className)}>
      <circle cx="26" cy="26" r="24" className="fill-emerald-500" />
      <path d="M15 27l7 7 15-16" pathLength={1} fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
