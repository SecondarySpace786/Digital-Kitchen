import type { RestaurantSeoSettings } from "@/lib/seo/settings";

/** What decides whether search engines may list a restaurant's pages. */
export interface VisibilityFacts {
  seo: Pick<RestaurantSeoSettings, "publicProfileEnabled" | "allowIndexing">;
  isDemo: boolean;
  dishCount: number;
  deliveryEnabled: boolean;
  onlineBookingEnabled: boolean;
  publicReviewsEnabled: boolean;
  reviewCount: number;
}

export type PublicPage = "profile" | "delivery" | "book" | "reviews";

/** One rule for the robots tag, the sitemap and the settings screen, so that they can never disagree. */
export function searchablePages(facts: VisibilityFacts): Record<PublicPage, boolean> {
  const listed = facts.seo.publicProfileEnabled && facts.seo.allowIndexing && !facts.isDemo && facts.dishCount > 0;
  return {
    profile: listed,
    delivery: listed && facts.deliveryEnabled,
    book: listed && facts.onlineBookingEnabled,
    reviews: listed && facts.publicReviewsEnabled && facts.reviewCount > 0,
  };
}

/** A dish with only a name and a price has nothing to read, so its page stays out of search results. */
export const dishIsWorthListing = (dish: { description: string | null; imageUrl: string | null }) =>
  Boolean(dish.description?.trim() || dish.imageUrl);
