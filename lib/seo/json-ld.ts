import { dishPath, profilePath } from "@/lib/seo/addresses";
import { restaurantPicture, SITE_NAME, type RestaurantFacts } from "@/lib/seo/metadata";
import { openingHoursSpecification } from "@/lib/seo/opening-hours";
import { absoluteUrl } from "@/lib/seo/site";
import type { RestaurantHoursInfo } from "@/lib/restaurant-hours";

type Data = Record<string, unknown>;
const CONTEXT = "https://schema.org";

/** Restaurant owners write these words, so nothing in them may close the script tag and run as code. */
export const serializeJsonLd = (data: unknown) =>
  JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, "0")}`);

const graph = (...items: Data[]) => ({ "@context": CONTEXT, "@graph": items });
const siteId = (name: string) => `${absoluteUrl("/")}/#${name}`;
const picture = (url: string) => (url.startsWith("/") ? absoluteUrl(url) : url);

export const platformJsonLd = (description: string) =>
  graph(
    { "@type": "Organization", "@id": siteId("organization"), name: SITE_NAME, url: absoluteUrl("/"), logo: absoluteUrl("/og/logo.png"), description },
    { "@type": "WebSite", "@id": siteId("website"), name: SITE_NAME, url: absoluteUrl("/"), publisher: { "@id": siteId("organization") }, inLanguage: "en" },
    {
      "@type": "SoftwareApplication", "@id": siteId("software"), name: SITE_NAME, url: absoluteUrl("/"), description,
      applicationCategory: "BusinessApplication", operatingSystem: "Web", publisher: { "@id": siteId("organization") },
    },
  );

export const breadcrumbs = (steps: { name: string; path: string }[]) => ({
  "@context": CONTEXT,
  "@type": "BreadcrumbList",
  itemListElement: steps.map((step, i) => ({ "@type": "ListItem", position: i + 1, name: step.name, item: absoluteUrl(step.path) })),
});

export const faqJsonLd = (faqs: { question: string; answer: string }[]) => ({
  "@context": CONTEXT,
  "@type": "FAQPage",
  mainEntity: faqs.map((faq) => ({ "@type": "Question", name: faq.question, acceptedAnswer: { "@type": "Answer", text: faq.answer } })),
});

export interface DishFacts {
  id: string;
  name: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  available: boolean;
  isVegetarian: boolean;
  isVegan: boolean;
  isGlutenFree: boolean;
}

export interface VenueFacts extends RestaurantFacts, RestaurantHoursInfo {
  phone: string | null;
  address: string | null;
  currency: string;
  location: { lat: number; lng: number } | null;
  onlineBookingEnabled: boolean;
}

const venueId = (slug: string) => `${absoluteUrl(profilePath(slug))}#restaurant`;

const offer = (price: number, currency: string, available: boolean) => ({
  "@type": "Offer", price: price.toFixed(2), priceCurrency: currency, availability: `${CONTEXT}/${available ? "InStock" : "SoldOut"}`,
});

const diets = (dish: DishFacts) => [
  ...(dish.isVegan ? ["VeganDiet"] : dish.isVegetarian ? ["VegetarianDiet"] : []),
  ...(dish.isGlutenFree ? ["GlutenFreeDiet"] : []),
].map((diet) => `${CONTEXT}/${diet}`);

const menuItem = (slug: string, dish: DishFacts, currency: string): Data => ({
  "@type": "MenuItem",
  name: dish.name,
  description: dish.description || undefined,
  image: dish.imageUrl ? picture(dish.imageUrl) : undefined,
  url: absoluteUrl(dishPath(slug, dish)),
  suitableForDiet: diets(dish).length ? diets(dish) : undefined,
  offers: offer(dish.price, currency, dish.available),
});

/**
 * The restaurant and its menu. Ratings are left out: Google does not accept stars that a
 * business publishes about itself, and they would have to match what the page shows.
 */
export function restaurantJsonLd(venue: VenueFacts, sections: { name: string; dishes: DishFacts[] }[]) {
  const { seo, slug } = venue;
  const prices = sections.flatMap((section) => section.dishes.map((dish) => dish.price)).filter((price) => price > 0);
  const image = restaurantPicture(venue)?.url;
  const profile = absoluteUrl(profilePath(slug));
  return graph({
    "@type": "Restaurant",
    "@id": venueId(slug),
    name: venue.name,
    url: profile,
    description: venue.description || undefined,
    image: image ? [picture(image)] : undefined,
    telephone: venue.phone || undefined,
    address: venue.address || seo.city
      ? { "@type": "PostalAddress", streetAddress: venue.address || undefined, addressLocality: seo.city || undefined }
      : undefined,
    geo: venue.location ? { "@type": "GeoCoordinates", latitude: venue.location.lat, longitude: venue.location.lng } : undefined,
    hasMap: seo.googleMapsUrl || undefined,
    sameAs: [seo.instagramUrl, seo.facebookUrl].filter(Boolean).length ? [seo.instagramUrl, seo.facebookUrl].filter(Boolean) : undefined,
    servesCuisine: seo.cuisines.length ? seo.cuisines : undefined,
    priceRange: prices.length ? `${venue.currency} ${Math.min(...prices)}-${Math.max(...prices)}` : undefined,
    openingHoursSpecification: openingHoursSpecification(venue),
    acceptsReservations: venue.onlineBookingEnabled,
    menu: `${profile}#menu`,
    hasMenu: sections.length
      ? {
          "@type": "Menu", "@id": `${profile}#menu`, name: `${venue.name} menu`,
          hasMenuSection: sections.map((section) => ({
            "@type": "MenuSection", name: section.name, hasMenuItem: section.dishes.map((dish) => menuItem(slug, dish, venue.currency)),
          })),
        }
      : undefined,
  });
}

export const dishJsonLd = (venue: VenueFacts, dish: DishFacts) => ({
  "@context": CONTEXT,
  ...menuItem(venue.slug, dish, venue.currency),
  offers: { ...offer(dish.price, venue.currency, dish.available), url: absoluteUrl(dishPath(venue.slug, dish)), seller: { "@type": "Restaurant", "@id": venueId(venue.slug), name: venue.name } },
});
