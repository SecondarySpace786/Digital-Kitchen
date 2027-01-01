import "server-only";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { currentSlug } from "@/services/seo/address.service";
import type { ChangeEvent } from "@/lib/realtime/change-feed";
import { TOPICS, type Topic } from "@/lib/realtime/topics";
import { readGuestIdentity } from "@/services/cx/identity.service";
import type { CookieReader } from "@/services/guest.service";

/** Who is listening, what they may hear, and when to check their access again. */
export interface Audience {
  sees: (event: ChangeEvent) => boolean;
  affectsAccess: (event: ChangeEvent) => boolean;
  stillAllowed: () => Promise<boolean>;
}

export const includes = (topics: Topic[], topic: Topic) => topics.includes(topic);

/** Hears about the points and rewards of the one customer this browser proved to be. */
async function ownRewards(restaurantId: string, readCookie: CookieReader) {
  const customerId = (await readGuestIdentity(restaurantId, readCookie))?.customerId;
  return (e: ChangeEvent) => !!customerId && includes(TOPICS.guestPrivate, e.topic) && e.keys.includes(customerId);
}

export async function guestTableAudience(slug: string, token: string, readCookie: CookieReader): Promise<Audience> {
  const find = (restaurant: { slug: string } | { id: string }) =>
    prisma.table.findFirst({
      where: { qrCodeToken: token, isActive: true, restaurant: { ...restaurant, isActive: true } },
      select: { id: true, restaurantId: true },
    });
  const table = await find({ slug: await currentSlug(slug) });
  if (!table) throw new NotFoundError("This table QR code is invalid or no longer active.");

  const venueWide: Topic[] = [...TOPICS.publicMenu, ...TOPICS.guestOffers, "GameSession"];
  const mine = await ownRewards(table.restaurantId, readCookie);
  return {
    // Named topics only: a guest must not even learn that a complaint was filed.
    sees: (e) =>
      e.restaurantId === table.restaurantId &&
      (includes(venueWide, e.topic) || mine(e) || (includes(TOPICS.guestVisit, e.topic) && e.keys.includes(table.id))),
    affectsAccess: (e) =>
      e.restaurantId === table.restaurantId &&
      (e.topic === "Restaurant" || (e.topic === "Table" && e.keys.includes(table.id))),
    // By id, because the restaurant's public address may change during the visit.
    stillAllowed: async () => !!(await find({ id: table.restaurantId })),
  };
}

/** Anonymous visitors of a restaurant's public pages: menu, booking and review changes. */
export async function venueAudience(slug: string, readCookie: CookieReader): Promise<Audience> {
  const restaurant = await prisma.restaurant.findFirst({
    where: { slug: await currentSlug(slug), isActive: true },
    select: { id: true },
  });
  if (!restaurant) throw new NotFoundError("Restaurant not found or currently inactive.");

  const open: Topic[] = [...TOPICS.publicMenu, ...TOPICS.publicBooking, ...TOPICS.guestOffers, "Review"];
  const mine = await ownRewards(restaurant.id, readCookie);
  return {
    sees: (e) => e.restaurantId === restaurant.id && (includes(open, e.topic) || mine(e)),
    affectsAccess: () => false,
    stillAllowed: async () => true,
  };
}
