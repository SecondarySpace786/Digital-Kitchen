import React from "react";
import { cn } from "@/lib/utils";

export interface PanelProps
  extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title?: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  /** Removes body padding, e.g. for edge-to-edge tables and lists. */
  flush?: boolean;
  as?: "section" | "div" | "article";
}

/** The standard surface for a block of related content on a page. */
export function Panel({
  title,
  description,
  icon,
  actions,
  flush = false,
  as: Tag = "section",
  className,
  children,
  ...props
}: PanelProps) {
  const hasHeader = title || description || actions;
  return (
    <Tag
      className={cn(
        "flex min-w-0 flex-col rounded-2xl border border-zinc-200 bg-white shadow-xs",
        className
      )}
      {...props}
    >
      {hasHeader && (
        <header className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div className="flex min-w-0 items-start gap-2.5">
            {icon && (
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600">
                {icon}
              </span>
            )}
            <div className="min-w-0">
              {title && (
                <h3 className="truncate text-sm font-semibold tracking-tight text-zinc-900">
                  {title}
                </h3>
              )}
              {description && (
                <p className="mt-0.5 text-xs text-zinc-500">{description}</p>
              )}
            </div>
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={cn("min-h-0 flex-1", !flush && "px-5 pb-5", !hasHeader && !flush && "pt-5")}>
        {children}
      </div>
    </Tag>
  );
}
