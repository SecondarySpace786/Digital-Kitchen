import "server-only";
import { isPinAuthMode, PIN_DEV_USER_ID } from "@/lib/auth-mode";
import { auth } from "@/lib/auth";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";
import type { ChangeEvent } from "@/lib/realtime/change-feed";
import { TOPICS, type Topic } from "@/lib/realtime/topics";

/** Who is listening, what they may hear, and when to check their access again. */
export interface Audience {
  sees: (event: ChangeEvent) => boolean;
  affectsAccess: (event: ChangeEvent) => boolean;
  stillAllowed: () => Promise<boolean>;
}

const includes = (topics: Topic[], topic: Topic) => topics.includes(topic);

async function staffAudience(): Promise<Audience> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId && !isPinAuthMode()) throw new UnauthorizedError();

  const isSuperAdmin = session?.user?.role === "SUPER_ADMIN" && !isPinAuthMode();
  const restaurantId = isSuperAdmin ? null : (await requireTenantApiSession()).restaurantId;

  const stillAllowed = async () => {
    if (!userId || userId === PIN_DEV_USER_ID) return true;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true, restaurantId: true, role: true, sessionsRevokedAt: true },
    });
    if (!user?.isActive) return false;
    if (user.sessionsRevokedAt && (session?.user?.authAt ?? 0) < user.sessionsRevokedAt.getTime()) return false;
    return isSuperAdmin ? user.role === "SUPER_ADMIN" : user.restaurantId === restaurantId;
  };
  if (!(await stillAllowed())) throw new ForbiddenError();

  return {
    sees: (e) =>
      restaurantId ? e.restaurantId === restaurantId : includes(TOPICS.admin, e.topic),
    affectsAccess: (e) => e.topic === "User" && !!userId && e.keys.includes(userId),
    stillAllowed,
  };
}

async function guestTableAudience(slug: string, token: string): Promise<Audience> {
  const find = () =>
    prisma.table.findFirst({
      where: { qrCodeToken: token, isActive: true, restaurant: { slug, isActive: true } },
      select: { id: true, restaurantId: true },
    });
  const table = await find();
  if (!table) throw new NotFoundError("This table QR code is invalid or no longer active.");

  const venueWide: Topic[] = [...TOPICS.publicMenu, "GameSession"];
  return {
    // Named topics only: a guest must not even learn that a complaint was filed.
    sees: (e) =>
      e.restaurantId === table.restaurantId &&
      (includes(venueWide, e.topic) || (includes(TOPICS.guestVisit, e.topic) && e.keys.includes(table.id))),
    affectsAccess: (e) =>
      e.restaurantId === table.restaurantId &&
      (e.topic === "Restaurant" || (e.topic === "Table" && e.keys.includes(table.id))),
    stillAllowed: async () => !!(await find()),
  };
}

async function trackingAudience(key: string): Promise<Audience> {
  const delivery = await prisma.delivery.findFirst({
    where: {
      OR: [
        { orderId: key },
        { id: key },
        { deliveryCode: { equals: key, mode: "insensitive" } },
        { order: { orderNumber: { equals: key, mode: "insensitive" } } },
      ],
    },
    select: { id: true, orderId: true, riderId: true, restaurantId: true },
  });
  if (!delivery) throw new NotFoundError("Delivery order not found.");

  const own = new Set([delivery.id, delivery.orderId]);
  let riderId = delivery.riderId;
  return {
    sees: (e) => {
      if (e.restaurantId !== delivery.restaurantId) return false;
      if (!includes(TOPICS.tracking, e.topic) && e.topic !== "DeliveryMessage") return false;
      if (e.topic === "DeliveryRider") return !!riderId && e.keys.includes(riderId);
      const mine = e.keys.some((k) => own.has(k));
      if (mine && e.topic === "Delivery") {
        riderId = e.keys.find((k) => !own.has(k)) ?? riderId;
      }
      return mine;
    },
    affectsAccess: () => false,
    stillAllowed: async () => true,
  };
}

async function riderAudience(riderCode: string): Promise<Audience> {
  const find = () =>
    prisma.deliveryRider.findFirst({
      where: { riderCode: { equals: riderCode, mode: "insensitive" }, isActive: true },
      select: { id: true, restaurantId: true },
    });
  const rider = await find();
  if (!rider) throw new NotFoundError("Rider not found.");

  return {
    sees: (e) => e.restaurantId === rider.restaurantId && includes(TOPICS.rider, e.topic) && e.keys.includes(rider.id),
    affectsAccess: (e) => e.topic === "DeliveryRider" && e.keys.includes(rider.id),
    stillAllowed: async () => !!(await find()),
  };
}

/** Anonymous visitors of a restaurant's public pages: menu, booking and review changes. */
async function venueAudience(slug: string): Promise<Audience> {
  const restaurant = await prisma.restaurant.findFirst({
    where: { slug, isActive: true },
    select: { id: true },
  });
  if (!restaurant) throw new NotFoundError("Restaurant not found or currently inactive.");

  const open: Topic[] = [...TOPICS.publicMenu, ...TOPICS.publicBooking, "Review"];
  return {
    sees: (e) => e.restaurantId === restaurant.id && includes(open, e.topic),
    affectsAccess: () => false,
    stillAllowed: async () => true,
  };
}

export function resolveAudience(params: URLSearchParams): Promise<Audience> {
  const slug = params.get("slug");
  const token = params.get("token");
  const order = params.get("order");
  const rider = params.get("rider");

  if (slug && token) return guestTableAudience(slug, token);
  if (slug) return venueAudience(slug);
  if (order) return trackingAudience(order.trim());
  if (rider) return riderAudience(rider.trim());
  return staffAudience();
}
