import Link from "next/link";
import { ChevronRight, Utensils } from "lucide-react";
import { sizedImage } from "@/lib/image-url";
import { profilePath } from "@/lib/seo/addresses";
import { languageOf } from "@/lib/seo/language";
import { cn } from "@/lib/utils";

export const CARD = "rounded-3xl border border-zinc-200 bg-white p-5 shadow-xs sm:p-6";
export const ACTION = "inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600";
export const PRIMARY = `${ACTION} bg-zinc-900 text-amber-400 hover:bg-zinc-800`;
export const SECONDARY = `${ACTION} border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100`;

/** Words an owner typed, in their own language and direction. */
export const Words = ({ children, className }: { children: string; className?: string }) => <span {...languageOf(children)} className={className}>{children}</span>;

export function Breadcrumbs({ steps }: { steps: { name: string; path: string }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-xs text-zinc-600">
        {steps.map((step, i) => (
          <li key={step.path} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-zinc-400" />}
            {i < steps.length - 1
              ? <Link href={step.path} className="py-1 font-semibold hover:text-zinc-900 hover:underline"><Words>{step.name}</Words></Link>
              : <span aria-current="page" className="py-1"><Words>{step.name}</Words></span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function DishPicture({ url, name, width, className, eager }: { url: string | null; name: string; width: number; className: string; eager?: boolean }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={sizedImage(url, width)} alt={name} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" className={cn("object-cover", className)} />
  ) : (
    <span aria-hidden className={cn("flex items-center justify-center bg-amber-50 text-amber-600", className)}><Utensils className="h-6 w-6" /></span>
  );
}

/** The way from the ordering, booking and review pages to the restaurant's own page. Shown only while that page is public. */
export function ProfileLink({ venue }: { venue: { name: string; slug: string; seo: { publicProfileEnabled: boolean } } | null }) {
  return venue?.seo.publicProfileEnabled ? (
    <footer className="bg-[#f8f7f4] px-4 pb-24 text-center text-xs text-zinc-600">
      <Link href={profilePath(venue.slug)} className="inline-flex min-h-8 items-center font-semibold hover:text-zinc-900 hover:underline">
        <span>Menu, opening hours and contact of <Words>{venue.name}</Words></span>
      </Link>
    </footer>
  ) : null;
}
