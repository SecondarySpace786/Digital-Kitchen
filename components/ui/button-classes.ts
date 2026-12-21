import { cn } from "@/lib/utils";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "soft"
  | "danger";

export type ButtonSize = "xs" | "sm" | "md" | "lg" | "icon";

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-zinc-900 text-white border border-zinc-900 shadow-sm hover:bg-zinc-800 active:bg-zinc-950",
  secondary:
    "bg-amber-500 text-zinc-950 border border-amber-500 shadow-sm hover:bg-amber-400 active:bg-amber-500",
  outline:
    "bg-white text-zinc-800 border border-zinc-200 shadow-xs hover:bg-zinc-50 hover:border-zinc-300 active:bg-zinc-100",
  ghost:
    "bg-transparent text-zinc-700 border border-transparent hover:bg-zinc-100 hover:text-zinc-900 active:bg-zinc-200/70",
  soft:
    "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 active:bg-amber-100",
  danger:
    "bg-rose-600 text-white border border-rose-600 shadow-sm hover:bg-rose-700 active:bg-rose-800",
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: "h-7 px-2.5 text-xs rounded-lg gap-1",
  sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
  md: "h-10 px-4 text-sm rounded-xl gap-2",
  lg: "h-12 px-5 text-base rounded-xl gap-2.5",
  icon: "h-9 w-9 rounded-xl",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}) {
  return cn(
    "inline-flex select-none items-center justify-center whitespace-nowrap font-semibold tracking-[-0.005em] transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50",
    variantClasses[variant],
    sizeClasses[size],
    className
  );
}
