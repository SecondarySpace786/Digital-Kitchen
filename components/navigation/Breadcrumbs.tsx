"use client";

import React, { Fragment } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Star } from "lucide-react";
import { useNavigation } from "@/components/navigation/NavigationProvider";
import { formatBreadcrumbSubSegment } from "@/lib/nav-match";
import { breadcrumbsOf } from "@/lib/navigation/items";
import { cn } from "@/lib/utils";

/** "Group / Page / Tab", with a star that pins the exact page or tab. */
export function Breadcrumbs({ fallback }: { fallback: string }) {
  const { active, items, variant, isFavourite, toggleFavourite } = useNavigation();
  const pathname = usePathname();
  const nested = active && formatBreadcrumbSubSegment(pathname, active.href);
  const crumbs = [...breadcrumbsOf(active, items), ...(nested ? [{ label: nested, href: undefined }] : [])];
  if (crumbs.length === 0) crumbs.push({ label: fallback, href: undefined });
  const pinned = !!active && isFavourite(active.href);

  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1">
      <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
        {crumbs.map(({ label, href }, index) => {
          const last = index === crumbs.length - 1;
          return (
            <Fragment key={`${index}${label}`}>
              {index > 0 && <li className="hidden shrink-0 text-zinc-400 sm:block" aria-hidden="true">/</li>}
              <li className={cn("truncate", last ? "font-semibold text-zinc-900" : "hidden shrink text-zinc-500 sm:block")}
                aria-current={last ? "page" : undefined}>
                {href && !last ? <Link href={href} className="rounded hover:text-zinc-900 hover:underline">{label}</Link> : label}
              </li>
            </Fragment>
          );
        })}
      </ol>
      {active && variant === "restaurant" && (
        <button type="button" onClick={() => toggleFavourite(active)} aria-pressed={pinned}
          aria-label={pinned ? `Remove ${active.label} from favourites` : `Add ${active.label} to favourites`}
          title={pinned ? "Remove from favourites" : "Add to favourites"}
          className="inline-flex h-9 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 hover:text-amber-500 focus-visible:outline-2 focus-visible:outline-amber-500">
          <Star className={cn("h-3.5 w-3.5", pinned && "fill-current text-amber-500")} />
        </button>
      )}
    </nav>
  );
}
