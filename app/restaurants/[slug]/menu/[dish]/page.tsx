import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { JsonLd } from "@/components/seo/JsonLd";
import { DishDetail } from "@/features/public-site/DishDetail";
import { dishIdOf, dishPath, profilePath } from "@/lib/seo/addresses";
import { breadcrumbs, dishJsonLd } from "@/lib/seo/json-ld";
import { dishMetadata, NOT_LISTED } from "@/lib/seo/metadata";
import { dishIsWorthListing, searchablePages } from "@/lib/seo/visibility";
import { getPublicMenu, getPublicVenue } from "@/services/seo/public-profile.service";

export const instant = false;

const OTHER_DISHES = 6;
interface Props { params: Promise<{ slug: string; dish: string }> }

const findDish = cache(async (slug: string, segment: string) => {
  const venue = await getPublicVenue(slug);
  if (!venue?.seo.publicProfileEnabled) return null;
  const { sections } = await getPublicMenu(venue.id);
  const section = sections.find(({ dishes }) => dishes.some(({ id }) => id === dishIdOf(segment)));
  const dish = section?.dishes.find(({ id }) => id === dishIdOf(segment));
  return section && dish ? { venue, section, dish } : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const { slug, dish: segment } = await params;
  const found = await findDish(slug, segment);
  return found ? dishMetadata(found.venue, found.dish, searchablePages(found.venue.facts).profile && dishIsWorthListing(found.dish)) : NOT_LISTED;
}

export default async function DishPage({ params }: Props) {
  await connection();
  const { slug, dish: segment } = await params;
  const found = await findDish(slug, segment);
  if (!found) notFound();
  const { venue, section, dish } = found;
  const steps = [{ name: venue.name, path: profilePath(venue.slug) }, { name: dish.name, path: dishPath(venue.slug, dish) }];
  return (
    <>
      <JsonLd data={dishJsonLd(venue, dish)} />
      <JsonLd data={breadcrumbs(steps)} />
      <DishDetail venue={venue} dish={dish} steps={steps} others={section.dishes.filter(({ id, available }) => id !== dish.id && available).slice(0, OTHER_DISHES)} />
    </>
  );
}
