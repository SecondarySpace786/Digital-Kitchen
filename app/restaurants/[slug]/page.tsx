import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { JsonLd } from "@/components/seo/JsonLd";
import { RestaurantProfile } from "@/features/public-site/RestaurantProfile";
import { restaurantJsonLd } from "@/lib/seo/json-ld";
import { NOT_LISTED, restaurantMetadata } from "@/lib/seo/metadata";
import { searchablePages } from "@/lib/seo/visibility";
import { combosOnOffer, getPublicMenu, getPublicRating, getPublicVenue } from "@/services/seo/public-profile.service";

/** The whole page is sent at once, so it can be read without JavaScript. */
export const instant = false;

interface Props { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const venue = await getPublicVenue((await params).slug);
  return venue ? restaurantMetadata("profile", venue, searchablePages(venue.facts).profile) : NOT_LISTED;
}

export default async function RestaurantPage({ params }: Props) {
  await connection();
  const venue = await getPublicVenue((await params).slug);
  if (!venue?.seo.publicProfileEnabled) notFound();
  const [menu, rating] = await Promise.all([getPublicMenu(venue.id), getPublicRating(venue)]);
  return (
    <>
      <JsonLd data={restaurantJsonLd(venue, menu.sections)} />
      <RestaurantProfile venue={venue} sections={menu.sections} combos={combosOnOffer(menu)} rating={rating} />
    </>
  );
}
