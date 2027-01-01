import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import { dishPath, profilePath } from "@/lib/seo/addresses";
import { languageOf } from "@/lib/seo/language";
import { publicPagePath } from "@/lib/seo/metadata";
import { formatCurrency } from "@/lib/utils";
import type { PublicDish, PublicVenue } from "@/services/seo/public-profile.service";
import { Breadcrumbs, CARD, DishPicture, PRIMARY, SECONDARY, Words } from "./parts";

const LABEL = "rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-700";

const labelsOf = (dish: PublicDish) => [
  dish.isVegan ? "Vegan" : dish.isVegetarian && "Vegetarian",
  dish.isGlutenFree && "Gluten free",
  dish.spiceLevel !== "NONE" && `${dish.spiceLevel[0]}${dish.spiceLevel.slice(1).toLowerCase().replaceAll("_", " ")} spice`,
].filter((label): label is string => Boolean(label));

export function DishDetail({ venue, dish, others, steps }: { venue: PublicVenue; dish: PublicDish; others: PublicDish[]; steps: { name: string; path: string }[] }) {
  const labels = labelsOf(dish);
  return (
    <div className="min-h-screen bg-[#f8f7f4] text-zinc-900">
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <Breadcrumbs steps={steps} />
        <article className={`${CARD} grid gap-6 sm:grid-cols-2`}>
          <DishPicture url={dish.imageUrl} name={dish.name} width={800} eager className="aspect-[4/3] w-full rounded-2xl" />
          <div className="min-w-0">
            <h1 {...languageOf(dish.name)} className="break-words text-2xl font-extrabold tracking-tight">{dish.name}</h1>
            <p className="mt-1 text-xs text-zinc-600">at <Link href={profilePath(venue.slug)} className="font-semibold hover:underline"><Words>{venue.name}</Words></Link></p>
            <p className="mt-3 text-xl font-extrabold text-amber-700">{formatCurrency(dish.price, venue.currency)}</p>
            {!dish.available && <p className="mt-1 text-xs font-semibold text-rose-700">Not available right now</p>}
            {dish.description && <p {...languageOf(dish.description)} className="mt-3 whitespace-pre-line break-words text-sm leading-relaxed text-zinc-700">{dish.description}</p>}
            {labels.length > 0 && <ul aria-label="About this dish" className="mt-3 flex flex-wrap gap-1.5">{labels.map((label) => <li key={label} className={LABEL}>{label}</li>)}</ul>}
            {dish.allergens.length > 0 && <p className="mt-3 text-xs text-zinc-600">Contains {dish.allergens.join(", ")}</p>}
            {dish.options.length > 0 && (
              <div className="mt-4">
                <h2 className="text-xs font-bold text-zinc-900">Sizes and options</h2>
                <ul className="mt-1.5 divide-y divide-zinc-100 text-xs">{dish.options.map((option) => <li key={option.name} className="flex justify-between gap-3 py-1.5"><Words>{option.name}</Words><span className="font-semibold">{formatCurrency(option.price, venue.currency)}</span></li>)}</ul>
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              {venue.facts.deliveryEnabled && dish.available && <Link href={publicPagePath("delivery", venue.slug)} className={PRIMARY}><ShoppingBag aria-hidden className="h-3.5 w-3.5" />Order online</Link>}
              <Link href={`${profilePath(venue.slug)}#menu`} className={SECONDARY}>See the full menu</Link>
            </div>
          </div>
        </article>
        {others.length > 0 && (
          <section aria-labelledby="more" className="space-y-3">
            <h2 id="more" className="text-base font-bold">More from the menu</h2>
            <ul className="grid gap-3 sm:grid-cols-3">
              {others.map((other) => (
                <li key={other.id} className="relative flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-3 shadow-xs hover:border-amber-400">
                  <DishPicture url={other.imageUrl} name={other.name} width={160} className="h-12 w-12 shrink-0 rounded-xl" />
                  <div className="min-w-0">
                    <Link href={dishPath(venue.slug, other)} prefetch={false} {...languageOf(other.name)} className="line-clamp-2 break-words text-xs font-bold after:absolute after:inset-0 after:rounded-2xl">{other.name}</Link>
                    <p className="text-xs text-zinc-600">{formatCurrency(other.price, venue.currency)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
