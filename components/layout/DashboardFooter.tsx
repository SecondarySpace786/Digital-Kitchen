import React from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";

interface DashboardFooterProps {
  restaurantName: string | null;
  restaurantSlug: string | null;
}

const GUEST_PAGES = [
  { label: "Online ordering", path: "delivery" },
  { label: "Book a table", path: "book" },
  { label: "Public reviews", path: "reviews" },
];

export function DashboardFooter({ restaurantName, restaurantSlug }: DashboardFooterProps) {
  return (
    <footer
      data-dashboard-footer
      className="border-t border-zinc-200/80 px-4 py-5 text-xs text-zinc-500 sm:px-6 lg:px-8"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p>
          <span className="font-medium text-zinc-700">{restaurantName ?? "TableOS"}</span>
          <span className="mx-2 text-zinc-400" aria-hidden="true">
            /
          </span>
          Powered by TableOS
        </p>
        {restaurantSlug && (
          <nav aria-label="Guest pages" className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {GUEST_PAGES.map(({ label, path }) => (
              <Link
                key={path}
                href={`/${path}/${restaurantSlug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-zinc-600 transition-colors hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                {label}
                <ExternalLink className="h-3 w-3" />
              </Link>
            ))}
          </nav>
        )}
      </div>
    </footer>
  );
}
