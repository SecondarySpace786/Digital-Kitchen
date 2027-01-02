import "server-only";
import type { Prisma } from "@prisma/client";
import { dishPath } from "@/lib/seo/addresses";
import { PLATFORM_FEATURES } from "@/lib/seo/features";
import { publicPagePath } from "@/lib/seo/metadata";
import { parseSeoSettings } from "@/lib/seo/settings";
import { absoluteUrl } from "@/lib/seo/site";
import type { SitemapEntry } from "@/lib/seo/sitemap-xml";
import { dishIsWorthListing, searchablePages } from "@/lib/seo/visibility";
import { forGuests } from "@/services/organization/guests";
import { listedOrganizations } from "@/services/organization/public.service";
import { prisma } from "@/lib/prisma";

/** One file holds at most 50,000 addresses: 200 restaurants with four pages and up to 240 dishes each stay below that. */
const RESTAURANTS_PER_FILE = 200;
const DISHES_PER_RESTAURANT = 240;

const mayBeListed = async () => ({ isActive: true, demoWorkspace: { is: null }, ...(await forGuests()) }) satisfies Prisma.RestaurantWhereInput;

/** The list of files: one for the site itself, and as many as the restaurants need. */
export async function sitemapFiles(): Promise<SitemapEntry[]> {
  const files = Math.ceil((await prisma.restaurant.count({ where: await mayBeListed() })) / RESTAURANTS_PER_FILE);
  return [{ url: absoluteUrl("/sitemaps/site") }, ...Array.from({ length: files }, (_, i) => ({ url: absoluteUrl(`/sitemaps/restaurants-${i + 1}`) }))];
}

export const sitePages = (): SitemapEntry[] =>
  ["/", "/features", ...PLATFORM_FEATURES.map((feature) => `/features/${feature.slug}`)].map((path) => ({ url: absoluteUrl(path) }));

const latest = (...dates: (Date | null | undefined)[]) => new Date(Math.max(...dates.map((date) => date?.getTime() ?? 0)));

/** The branch pages of organizations with at least one branch that may be listed. */
export const branchPages = async (): Promise<SitemapEntry[]> => (await listedOrganizations()).map((slug) => ({ url: absoluteUrl(`/branches/${slug}`) }));

/** The public pages of one group of restaurants. Null when there is no such group. */
export async function restaurantPages(file: number): Promise<SitemapEntry[] | null> {
  const restaurants = await prisma.restaurant.findMany({
    where: await mayBeListed(),
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip: (file - 1) * RESTAURANTS_PER_FILE,
    take: RESTAURANTS_PER_FILE,
    select: {
      id: true, slug: true, updatedAt: true, alertThresholds: true, onlineBookingEnabled: true, publicReviewsEnabled: true,
      deliverySettings: { select: { isEnabled: true, updatedAt: true } },
    },
  });
  if (!restaurants.length) return null;

  const shown = restaurants.filter(({ alertThresholds }) => {
    const seo = parseSeoSettings(alertThresholds);
    return seo.publicProfileEnabled && seo.allowIndexing;
  });
  const ids = shown.map(({ id }) => id);
  const [dishes, reviews] = await Promise.all([
    prisma.menuItem.findMany({
      where: { restaurantId: { in: ids }, isAvailable: true, category: { isActive: true } },
      select: { id: true, restaurantId: true, name: true, description: true, imageUrl: true, updatedAt: true },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
    prisma.review.groupBy({ by: ["restaurantId"], where: { restaurantId: { in: ids } }, _count: { id: true }, _max: { createdAt: true } }),
  ]);
  const menus = Map.groupBy(dishes, (dish) => dish.restaurantId);
  const reviewed = new Map(reviews.map((row) => [row.restaurantId, row]));

  return shown.flatMap((restaurant) => {
    const menu = menus.get(restaurant.id) ?? [];
    const review = reviewed.get(restaurant.id);
    const pages = searchablePages({
      seo: parseSeoSettings(restaurant.alertThresholds), isDemo: false, dishCount: menu.length, reviewCount: review?._count.id ?? 0,
      deliveryEnabled: restaurant.deliverySettings?.isEnabled ?? true,
      onlineBookingEnabled: restaurant.onlineBookingEnabled, publicReviewsEnabled: restaurant.publicReviewsEnabled,
    });
    const menuChanged = latest(restaurant.updatedAt, ...menu.map((dish) => dish.updatedAt));
    const changedAt = { profile: menuChanged, delivery: latest(menuChanged, restaurant.deliverySettings?.updatedAt), book: restaurant.updatedAt, reviews: review?._max.createdAt };
    const entries: SitemapEntry[] = (["profile", "delivery", "book", "reviews"] as const)
      .filter((page) => pages[page])
      .map((page) => ({ url: absoluteUrl(publicPagePath(page, restaurant.slug)), changedAt: changedAt[page] }));
    if (pages.profile) {
      entries.push(...menu.filter(dishIsWorthListing).slice(0, DISHES_PER_RESTAURANT)
        .map((dish) => ({ url: absoluteUrl(dishPath(restaurant.slug, dish)), changedAt: dish.updatedAt })));
    }
    return entries;
  });
}
