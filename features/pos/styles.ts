import { cn } from "@/lib/utils";

export const field =
  "h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs outline-none focus:border-amber-500";

export const choice = (active: boolean) =>
  cn(
    "motion-button min-h-10 rounded-xl border px-3 text-xs font-bold cursor-pointer",
    active ? "border-amber-600 bg-amber-50 text-amber-900" : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50",
  );
