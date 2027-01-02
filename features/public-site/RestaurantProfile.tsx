import Link from "next/link";
import { CalendarCheck, Clock, MapPin, Phone, ShoppingBag, Star } from "lucide-react";
import { formatRestaurantTimings, isOpenNow } from "@/lib/restaurant-hours";
import { dishPath } from "@/lib/seo/addresses";
import { publicPagePath } from "@/lib/seo/metadata";
import { languageOf } from "@/lib/seo/language";
import { cn, formatCurrency } from "@/lib/utils";
import type { combosOnOffer, getPublicMenu, getPublicRating, PublicVenue } from "@/services/seo/public-profile.service";
import { BranchNotice } from "./BranchNotice";
import { CARD, DishPicture, PRIMARY, SECONDARY, Words } from "./parts";

interface Props {
  venue: PublicVenue;
  sections: Awaited<ReturnType<typeof getPublicMenu>>["sections"];
  combos: ReturnType<typeof combosOnOffer>;
  rating: Awaited<ReturnType<typeof getPublicRating>>;
}

const mapLink = ({ address, name, seo }: PublicVenue) =>
  seo.googleMapsUrl || (address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([name, address, seo.city].filter(Boolean).join(", "))}` : null);

const FACT = "inline-flex items-center gap-1.5 hover:text-amber-700 hover:underline";

function Facts({ venue }: { venue: PublicVenue }) {
  const hours = formatRestaurantTimings(venue);
  const open = isOpenNow(venue);
  const map = mapLink(venue);
  const known = venue.address?.toLowerCase() ?? "";
  const place = [venue.address, ...[venue.seo.area, venue.seo.city].filter((part) => !known.includes(part.toLowerCase()))].filter(Boolean).join(", ");
  return (
    <address className="mt-4 flex flex-col gap-2 text-xs not-italic text-zinc-700 sm:flex-row sm:flex-wrap sm:gap-x-5">
      {place && (map
        ? <a href={map} target="_blank" rel="noopener noreferrer" className={FACT}><MapPin aria-hidden className="h-3.5 w-3.5 shrink-0 text-amber-600" /><Words>{place}</Words></a>
        : <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden className="h-3.5 w-3.5 shrink-0 text-amber-600" /><Words>{place}</Words></span>)}
      {venue.phone && <a href={`tel:${venue.phone.replace(/[^\d+]/g, "")}`} className={FACT}><Phone aria-hidden className="h-3.5 w-3.5 shrink-0 text-amber-600" />{venue.phone}</a>}
      {hours && (
        <span className="inline-flex items-center gap-1.5">
          <Clock aria-hidden className="h-3.5 w-3.5 shrink-0 text-amber-600" />{hours}
          {open !== null && <span className={cn("rounded-full px-2.5 py-0.5 text-[10px] font-bold", open ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700")}>{open ? "Open now" : "Closed now"}</span>}
        </span>
      )}
      {[["Instagram", venue.seo.instagramUrl], ["Facebook", venue.seo.facebookUrl]].map(([label, url]) => url && (
        <a key={label} href={url} target="_blank" rel="noopener noreferrer" className={`${FACT} font-semibold`}>{label}</a>
      ))}
    </address>
  );
}

/** Everything a guest looks for before visiting, readable without JavaScript. */
export function RestaurantProfile({ venue, sections, combos, rating }: Props) {
  const { slug, name, currency, facts, seo } = venue;
  return (
    <div className="min-h-screen bg-[#f8f7f4] text-zinc-900">
      <BranchNotice venue={venue} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <header className={cn(CARD, "overflow-hidden")}>
          {venue.coverImageUrl && <DishPicture url={venue.coverImageUrl} name={`${name} cover`} width={1200} eager className="mb-5 aspect-[16/6] w-full rounded-2xl" />}
          <div className="flex items-start gap-3.5">
            {venue.logoUrl && <DishPicture url={venue.logoUrl} name={`${name} logo`} width={160} eager={!venue.coverImageUrl} className="h-16 w-16 shrink-0 rounded-2xl border border-zinc-200" />}
            <div className="min-w-0">
              {seo.cuisines.length > 0 && <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">{seo.cuisines.join(" · ")}</p>}
              <h1 {...languageOf(name)} className="break-words text-2xl font-extrabold tracking-tight">{name}</h1>
              {rating && (
                <Link href={publicPagePath("reviews", slug)} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 hover:underline">
                  <Star aria-hidden className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />{rating.average} out of 5 · {rating.count.toLocaleString("en-US")} {rating.count === 1 ? "review" : "reviews"}
                </Link>
              )}
            </div>
          </div>
          {venue.description && <p {...languageOf(venue.description)} className="mt-4 max-w-3xl whitespace-pre-line break-words text-sm leading-relaxed text-zinc-700">{venue.description}</p>}
          <Facts venue={venue} />
          <div className="mt-5 flex flex-wrap gap-2">
            {facts.deliveryEnabled && facts.dishCount > 0 && <Link href={publicPagePath("delivery", slug)} className={PRIMARY}><ShoppingBag aria-hidden className="h-3.5 w-3.5" />Order online</Link>}
            {facts.onlineBookingEnabled && <Link href={publicPagePath("book", slug)} className={SECONDARY}><CalendarCheck aria-hidden className="h-3.5 w-3.5 text-amber-600" />Book a table</Link>}
            {facts.publicReviewsEnabled && <Link href={publicPagePath("reviews", slug)} className={SECONDARY}><Star aria-hidden className="h-3.5 w-3.5 text-amber-600" />Reviews</Link>}
          </div>
        </header>

        {combos.length > 0 && (
          <section aria-labelledby="deals" className="space-y-3">
            <h2 id="deals" className="text-lg font-bold">Deals</h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {combos.map((combo) => (
                <li key={combo.id} className="flex gap-3 rounded-2xl border border-amber-200 bg-white p-4 shadow-xs">
                  <DishPicture url={combo.imageUrl} name={combo.name} width={200} className="h-16 w-16 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <h3 {...languageOf(combo.name)} className="break-words text-sm font-bold">{combo.name}</h3>
                    <p className="text-xs text-zinc-600">{combo.parts.join(", ")}</p>
                    <p className="mt-1 text-sm font-extrabold">{formatCurrency(combo.price, currency)}{combo.before > combo.price && <s className="ml-2 text-xs font-medium text-zinc-500">{formatCurrency(combo.before, currency)}</s>}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section id="menu" aria-labelledby="menu-title" className="scroll-mt-6 space-y-5">
          <h2 id="menu-title" className="text-lg font-bold">Menu and prices</h2>
          {sections.length === 0 && <p className={cn(CARD, "text-center text-sm text-zinc-600")}>The menu is being prepared. Please call the restaurant for today’s dishes.</p>}
          {sections.length > 1 && (
            <nav aria-label="Menu sections" className="flex flex-wrap gap-1.5">
              {sections.map((section, i) => <a key={section.id} href={`#menu-${i + 1}`} className="inline-flex min-h-8 items-center rounded-full border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:border-amber-400"><Words>{section.name}</Words></a>)}
            </nav>
          )}
          {sections.map((section, i) => (
            <section key={section.id} id={`menu-${i + 1}`} className="scroll-mt-6 space-y-2.5">
              <h3 {...languageOf(section.name)} className="text-base font-bold">{section.name}</h3>
              {section.description && <p {...languageOf(section.description)} className="text-xs text-zinc-600">{section.description}</p>}
              <ul className="grid gap-3 sm:grid-cols-2">
                {section.dishes.map((dish) => (
                  <li key={dish.id} className="relative flex gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs transition-colors hover:border-amber-400">
                    <DishPicture url={dish.imageUrl} name={dish.name} width={200} className="h-16 w-16 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4 {...languageOf(dish.name)} className="min-w-0 break-words text-sm font-bold"><Link href={dishPath(slug, dish)} prefetch={false} className="after:absolute after:inset-0 after:rounded-2xl">{dish.name}</Link></h4>
                        <span className="shrink-0 text-sm font-extrabold">{formatCurrency(dish.price, currency)}</span>
                      </div>
                      {dish.description && <p {...languageOf(dish.description)} className="line-clamp-2 text-xs text-zinc-600">{dish.description}</p>}
                      {!dish.available && <p className="mt-1 text-[11px] font-semibold text-rose-700">Not available right now</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      </main>
    </div>
  );
}
