import type { Metadata } from "next";
import { sharePicture } from "@/lib/image-url";
import { dishPath, profilePath } from "@/lib/seo/addresses";
import type { RestaurantSeoSettings } from "@/lib/seo/settings";
import { absoluteUrl } from "@/lib/seo/site";
import { placeOf, shorten } from "@/lib/seo/text";
import type { PublicPage } from "@/lib/seo/visibility";
import { formatCurrency } from "@/lib/utils";

export const SITE_NAME = "TableOS";
const SHARE_SIZE = { width: 1200, height: 630 };
const SITE_PICTURE = { url: "/og/tableos.png", alt: "TableOS, software that runs the whole restaurant" };
const MAX_TITLE = 65;
const MAX_DESCRIPTION = 160;

export interface PageFacts {
  title: string;
  description: string;
  path: string;
  searchable?: boolean;
  /** Shown above the title in previews. */
  siteName?: string;
  picture?: { url: string; alt: string } | null;
}

/** Title, description, canonical address, robots and share previews of one page. Nothing else of the page may be published. */
export function pageMetadata({ title, description, path, searchable = true, siteName = SITE_NAME, picture }: PageFacts): Metadata {
  const url = absoluteUrl(path);
  const shared = picture ? { ...picture, url: absoluteUrlOf(sharePicture(picture.url, SHARE_SIZE)) } : { ...SITE_PICTURE, url: absoluteUrl(SITE_PICTURE.url) };
  const images = [{ ...SHARE_SIZE, ...shared }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    robots: searchable ? { index: true, follow: true, "max-image-preview": "large" } : { index: false, follow: true },
    openGraph: { type: "website", title, description, url, siteName, images },
    twitter: { card: "summary_large_image", title, description, images: [{ url: shared.url, alt: shared.alt }] },
  };
}

const absoluteUrlOf = (address: string) => (address.startsWith("/") ? absoluteUrl(address) : address);

export interface RestaurantFacts {
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  seo: RestaurantSeoSettings;
}

const canBeShared = (url: string | null) => Boolean(url) && !/\.svg($|\?)/i.test(url!);

/** The picture for previews: the owner's choice, then the cover, then the logo. */
export const restaurantPicture = ({ name, logoUrl, coverImageUrl, seo }: RestaurantFacts) => {
  const url = [seo.socialImageUrl || null, coverImageUrl, logoUrl].find(canBeShared);
  return url ? { url, alt: name } : null;
};

const PAGE_PATHS: Record<PublicPage, (slug: string) => string> = {
  profile: profilePath,
  delivery: (slug) => `/delivery/${slug}`,
  book: (slug) => `/book/${slug}`,
  reviews: (slug) => `/reviews/${slug}`,
};
export const publicPagePath = (page: PublicPage, slug: string) => PAGE_PATHS[page](slug);

/** The name is kept whole; what follows is dropped when the title would become too long to show. */
const titleOf = (...options: string[]) => options.find((title) => title.length <= MAX_TITLE) ?? options.at(-1)!;

function words(page: PublicPage, { name, description, seo }: RestaurantFacts) {
  const place = placeOf(seo);
  const named = [...new Set([place ? `${name}, ${place}` : name, seo.city ? `${name}, ${seo.city}` : name])];
  const where = place ? ` in ${place}` : "";
  const food = seo.cuisines.length ? `${seo.cuisines.slice(0, 3).join(", ")} food` : "the menu";
  const longest = (before: string, after: string) => titleOf(...named.map((n) => `${before}${n}${after}`), shorten(`${before}${name}`, MAX_TITLE));
  switch (page) {
    case "delivery":
      return { title: longest("Order Online from ", ""), description: `Order ${food} from ${name}${where}. See today's dishes and prices, choose your options and follow your delivery.` };
    case "book":
      return { title: longest("Book a Table at ", ""), description: `Book a table at ${name}${where}. Choose the date, time and number of guests online.` };
    case "reviews":
      return { title: longest("", " Reviews"), description: `What guests say about the food, service and atmosphere at ${name}${where}.` };
    case "profile":
      return {
        title: longest("", " | Menu and Prices"),
        description: description?.trim() || `See the menu and prices of ${name}${where}, with opening hours, address and contact details.`,
      };
  }
}

/** The words for one page of a restaurant. The owner's own title and description are for its profile only. */
export function restaurantPageWords(page: PublicPage, facts: RestaurantFacts) {
  const auto = words(page, facts);
  const own = page === "profile" && !facts.seo.autoGenerate;
  return {
    title: (own && facts.seo.customTitle) || auto.title,
    description: (own && facts.seo.customDescription) || shorten(auto.description, MAX_DESCRIPTION),
  };
}

export const restaurantMetadata = (page: PublicPage, facts: RestaurantFacts, searchable: boolean) =>
  pageMetadata({ ...restaurantPageWords(page, facts), path: publicPagePath(page, facts.slug), searchable, siteName: facts.name, picture: restaurantPicture(facts) });

/** The description names the price only as long as the page does too: both are read from the same menu. */
export function dishMetadata(venue: RestaurantFacts & { currency: string }, dish: { id: string; name: string; description: string | null; price: number; imageUrl: string | null }, searchable: boolean) {
  const price = formatCurrency(dish.price, venue.currency);
  return pageMetadata({
    title: titleOf(`${dish.name} at ${venue.name}`, shorten(dish.name, MAX_TITLE)),
    description: shorten([`${dish.name} at ${venue.name} for ${price}.`, dish.description].filter(Boolean).join(" "), MAX_DESCRIPTION),
    path: dishPath(venue.slug, dish),
    searchable,
    siteName: venue.name,
    picture: canBeShared(dish.imageUrl) ? { url: dish.imageUrl!, alt: dish.name } : restaurantPicture(venue),
  });
}

export const NOT_LISTED: Metadata = { robots: { index: false, follow: false } };
