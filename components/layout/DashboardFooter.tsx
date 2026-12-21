import React from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";

interface DashboardFooterProps {
  restaurantName: string | null;
  restaurantSlug: string | null;
}

/** Quiet footer with the restaurant's guest-facing pages, one click from any screen. */
export function DashboardFooter({ restaurantName, restaurantSlug }: DashboardFooterProps) {
  const guestPages = restaurantSlug
    ? [
        { label: "Online ordering", href: `/delivery/${restaurantSlug}` },
        { label: "Table booking", href: `/book/${restaurantSlug}` },
        { label: "Public reviews", href: `/reviews/${restaurantSlug}` },
      ]
    : [];

  return (
    <footer className="border-t border-zinc-200/80 px-4 pt-5 pb-24 text-xs text-zinc-500 sm:px-6 lg:px-8 lg:pb-5">
      <div className="mx-auto flex max-w-[1600px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p>
          <span className="font-medium text-zinc-700">{restaurantName ?? "TableOS"}</span>
          <span className="mx-2 text-zinc-300" aria-hidden="true">
            /
          </span>
          Powered by TableOS
        </p>
        {guestPages.length > 0 && (
          <nav aria-label="Guest pages" className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {guestPages.map((page) => (
              <Link
                key={page.href}
                href={page.href}
                target="_blank"
                className="inline-flex items-center gap-1 font-medium text-zinc-600 transition-colors hover:text-zinc-900"
              >
                {page.label}
                <ExternalLink className="h-3 w-3" />
              </Link>
            ))}
          </nav>
        )}
      </div>
    </footer>
  );
}
