import "server-only";
import { cache } from "react";
import { parseSeoSettings, type RestaurantSeoSettings } from "@/lib/seo/settings";
import type { DishFacts, VenueFacts } from "@/lib/seo/json-ld";
import type { VisibilityFacts } from "@/lib/seo/visibility";
import { pointOf } from "@/lib/delivery/geo";
import { prisma } from "@/lib/prisma";
import { deliveryReady } from "@/services/delivery/ready";
import { cachedMenu, isOnOffer } from "@/services/menu-cache.service";

const VENUE = {
  id: true, name: true, slug: true, description: true, logoUrl: true, coverImageUrl: true, phone: true, address: true, currency: true, timezone: true,
  openingTime: true, closingTime: true, openingDays: true, onlineBookingEnabled: true, publicReviewsEnabled: true, alertThresholds: true,
  demoWorkspace: { select: { restaurantId: true } },
  deliverySettings: { select: { isEnabled: true } },
  _count: { select: { menuItems: { where: { isAvailable: true, category: { isActive: true } } }, reviews: true } },
} as const;

type Row = NonNullable<Awaited<ReturnType<typeof readRow>>>;
const readRow = (where: { id: string } | { slug: string; isActive: true }) => prisma.restaurant.findUnique({ where, select: VENUE });

export interface PublicVenue extends VenueFacts {
  id: string;
  publicReviewsEnabled: boolean;
  timezone: string;
  facts: VisibilityFacts;
}

/** The pin the owner placed on the map for deliveries. It is shown to guests already. */
async function locationOf(restaurantId: string) {
  if (!(await deliveryReady())) return null;
  const config = await prisma.deliveryConfig.findUnique({ where: { restaurantId }, select: { pickupLat: true, pickupLng: true } });
  return pointOf(config?.pickupLat, config?.pickupLng);
}

/** Keeps only what may be published. The settings column also holds private rules, so it never leaves this file. */
async function toVenue({ alertThresholds, demoWorkspace, deliverySettings, _count, ...row }: Row): Promise<PublicVenue> {
  const seo: RestaurantSeoSettings = parseSeoSettings(alertThresholds);
  return {
    ...row, seo, location: await locationOf(row.id),
    facts: {
      seo, isDemo: demoWorkspace !== null, dishCount: _count.menuItems, reviewCount: _count.reviews,
      deliveryEnabled: deliverySettings?.isEnabled ?? true, onlineBookingEnabled: row.onlineBookingEnabled, publicReviewsEnabled: row.publicReviewsEnabled,
    },
  };
}

/** One restaurant as the public may see it. Read once per request, however many parts of the page ask. */
export const getPublicVenue = cache(async (slug: string) => {
  const row = await readRow({ slug, isActive: true });
  return row && toVenue(row);
});

export const getVenueById = async (id: string) => {
  const row = await readRow({ id });
  return row && toVenue(row);
};

export interface PublicDish extends DishFacts {
  sectionId: string;
  spiceLevel: string;
  allergens: string[];
  options: { name: string; price: number }[];
}

/** The whole menu of a restaurant, read again only after something in it has changed. */
export const getPublicMenu = cache((restaurantId: string) => cachedMenu(restaurantId, "profile", async () => {
  const [categories, combos] = await Promise.all([
    prisma.menuCategory.findMany({
      where: { restaurantId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true, name: true, description: true,
        items: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { variants: { orderBy: { priceDelta: "asc" } } } },
      },
    }),
    prisma.comboDeal.findMany({
      where: { restaurantId, isActive: true },
      orderBy: { createdAt: "desc" },
      include: { items: { include: { menuItem: { select: { name: true } } } } },
    }),
  ]);
  const sections = categories.filter((category) => category.items.length).map(({ items, ...category }) => ({
    ...category,
    dishes: items.map((item): PublicDish => ({
      id: item.id, sectionId: category.id, name: item.name, description: item.description, price: Number(item.basePrice), imageUrl: item.imageUrl,
      available: item.isAvailable, isVegetarian: item.isVegetarian, isVegan: item.isVegan, isGlutenFree: item.isGlutenFree,
      spiceLevel: item.spiceLevel, allergens: item.allergens,
      options: item.variants.map((variant) => ({ name: variant.name, price: Number(item.basePrice) + Number(variant.priceDelta) })),
    })),
  }));
  return {
    sections,
    combos: combos.map((combo) => ({
      id: combo.id, name: combo.name, description: combo.description, imageUrl: combo.imageUrl, price: Number(combo.comboPrice), before: Number(combo.originalPrice),
      validFrom: combo.validFrom, validUntil: combo.validUntil, parts: combo.items.map((part) => `${part.quantity} × ${part.menuItem.name}`),
    })),
  };
}));

export const combosOnOffer = (menu: Awaited<ReturnType<typeof getPublicMenu>>) => menu.combos.filter((combo) => isOnOffer(combo));

/** The average of all reviews. Null while reviews are hidden or there are none: nothing is invented. */
export async function getPublicRating(venue: PublicVenue) {
  if (!venue.publicReviewsEnabled || venue.facts.reviewCount === 0) return null;
  const { _avg, _count } = await prisma.review.aggregate({ where: { restaurantId: venue.id }, _avg: { rating: true }, _count: { id: true } });
  return _avg.rating === null ? null : { average: Number(_avg.rating.toFixed(1)), count: _count.id };
}
