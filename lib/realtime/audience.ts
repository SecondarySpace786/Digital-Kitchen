import "server-only";
import { isPinAuthMode, PIN_DEV_USER_ID } from "@/lib/auth-mode";
import { auth } from "@/lib/auth";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { requireTenantApiSession } from "@/lib/tenant";
import { guestTableAudience, includes, venueAudience, type Audience } from "@/lib/realtime/guest-audience";
import { TOPICS, type Topic } from "@/lib/realtime/topics";
import { deliveryReady } from "@/services/delivery/ready";
import { mayEnter } from "@/services/organization/access.service";
import type { CookieReader } from "@/services/guest.service";

export type { Audience };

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
    return isSuperAdmin ? user.role === "SUPER_ADMIN" : !!restaurantId && mayEnter({ id: userId, restaurantId: user.restaurantId }, restaurantId);
  };
  if (!(await stillAllowed())) throw new ForbiddenError();

  return {
    sees: (e) =>
      restaurantId ? e.restaurantId === restaurantId : includes(TOPICS.admin, e.topic),
    affectsAccess: (e) => e.topic === "User" && !!userId && e.keys.includes(userId),
    stillAllowed,
  };
}

const RIDER_TOPICS: Topic[] = ["DeliveryRider", "RiderLocation"];

async function trackingAudience(key: string): Promise<Audience> {
  const delivery = await prisma.delivery.findFirst({
    where: {
      orderId: key,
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
      if (RIDER_TOPICS.includes(e.topic)) return !!riderId && e.keys.includes(riderId);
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
  if (await deliveryReady()) throw new ForbiddenError("Please sign in to see your deliveries.");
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

export function resolveAudience(params: URLSearchParams, readCookie: CookieReader): Promise<Audience> {
  const slug = params.get("slug");
  const token = params.get("token");
  const order = params.get("order");
  const rider = params.get("rider");

  if (slug && token) return guestTableAudience(slug, token, readCookie);
  if (slug) return venueAudience(slug, readCookie);
  if (order) return trackingAudience(order.trim());
  if (rider) return riderAudience(rider.trim());
  return staffAudience();
}
