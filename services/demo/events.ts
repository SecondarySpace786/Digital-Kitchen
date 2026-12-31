import "server-only";
import { randomUUID } from "node:crypto";
import type { OrderStatus } from "@prisma/client";
import { createGuestPass, guestCookieName } from "@/lib/guest-access";
import { roleAccess } from "@/lib/viewer";
import { demoPhone } from "@/lib/demo/config";
import { guestOrderSchema, guestReviewSchema, guestServiceRequestSchema } from "@/lib/validations/guest";
import { prisma } from "@/lib/prisma";
import type { TenantSession } from "@/types";
import { createPublicBooking, createPublicBookingSchema, updateRestaurantBooking } from "@/services/booking.service";
import { createDeliveryOrder, createDeliveryOrderSchema, updateDeliveryRecord } from "@/services/delivery.service";
import { createGuestServiceRequest, placeGuestOrder, submitGuestReview, type CookieReader } from "@/services/guest.service";
import { cxReady } from "@/services/cx/ready";
import { screenReviewSafely } from "@/services/cx/review-complaint.service";
import { recordTablePayment, updateOrderStatus, updateServiceRequestStatus } from "@/services/operations.service";
import { dishServings } from "@/services/inventory/availability.service";
import { updateTableStatus } from "@/services/table.service";
import { deliveryReady } from "@/services/delivery/ready";
import { moveTrips, placeDelivery } from "./deliveries";
import { accountId } from "./workspace.service";

export interface DemoEnv {
  restaurantId: string;
  slug: string;
  viewer: TenantSession & { restaurantId: string };
}

export interface DemoEvent {
  text: string;
  href: string;
}

export async function demoEnv(restaurantId: string): Promise<DemoEnv> {
  const restaurant = await prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { slug: true, name: true } });
  const userId = accountId(restaurantId, "OWNER");
  return {
    restaurantId,
    slug: restaurant.slug,
    viewer: {
      ...roleAccess("OWNER"),
      userId,
      email: "",
      name: "Demo Owner",
      authMode: "traditional",
      authAt: Date.now(),
      restaurantId,
      restaurantSlug: restaurant.slug,
      restaurantName: restaurant.name,
    },
  };
}

const pick = <T>(items: T[]): T | undefined => items[Math.floor(Math.random() * items.length)];
const between = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const NAMES = ["Ayesha", "Imran", "Sana", "Kamran", "Hira", "Fahad", "Mahnoor", "Tariq"];
const noCookie = () => undefined;

/** The browser that placed this order, so later steps act as the same guest. */
export async function browserOf(order: { id: string; tableId: string | null; diningSessionId: string | null; guestKey: string | null }): Promise<CookieReader> {
  if (!order.tableId || !order.diningSessionId) return noCookie;
  const guestKey = order.guestKey ?? randomUUID();
  if (!order.guestKey) await prisma.order.update({ where: { id: order.id }, data: { guestKey } });
  const { value } = createGuestPass(order.diningSessionId, order.tableId, guestKey);
  return (name) => (name === guestCookieName(order.tableId!) ? value : undefined);
}

/** A basket can hold this many portions of dishes that share an ingredient. */
const MIN_SERVINGS = 4;

/** Dishes the kitchen still has stock for, so later steps are not refused. */
export async function dishes(env: DemoEnv) {
  const [menu, servings] = await Promise.all([
    prisma.menuItem.findMany({ where: { restaurantId: env.restaurantId, isAvailable: true }, select: { id: true, name: true }, take: 200 }),
    dishServings(env.restaurantId),
  ]);
  const low = new Set(servings.filter((d) => d.count < MIN_SERVINGS).map((d) => d.menuItemId));
  return menu.filter((item) => !low.has(item.id));
}

async function basket(env: DemoEnv, lines = between(1, 3)) {
  const menu = await dishes(env);
  return Array.from({ length: Math.min(lines, menu.length) }, () => ({ menuItemId: pick(menu)!.id, quantity: between(1, 2) }));
}

const oldest = (env: DemoEnv, status: OrderStatus) =>
  prisma.order.findFirst({
    where: { restaurantId: env.restaurantId, status, orderType: { not: "DELIVERY" } },
    orderBy: { createdAt: "asc" },
    select: { id: true, orderNumber: true },
  });

async function advance(env: DemoEnv, from: OrderStatus, to: OrderStatus, verb: string, href: string): Promise<DemoEvent | null> {
  const order = await oldest(env, from);
  if (!order) return null;
  await updateOrderStatus(env.viewer, order.id, to);
  return { text: `Order ${order.orderNumber} ${verb}`, href };
}

/** A free table, or one already seated when the floor is full. */
async function openTable(env: DemoEnv) {
  const tables = await prisma.table.findMany({ where: { restaurantId: env.restaurantId, isActive: true, status: { in: ["AVAILABLE", "OCCUPIED"] } } });
  const free = tables.filter((t) => t.status === "AVAILABLE");
  return pick(free.length ? free : tables);
}

export async function guestArrives(env: DemoEnv, lines?: number, tableId?: string): Promise<DemoEvent | null> {
  const table = tableId
    ? await prisma.table.findFirst({ where: { id: tableId, restaurantId: env.restaurantId } })
    : await openTable(env);
  const items = await basket(env, lines);
  if (!table || !items.length) return null;
  const input = guestOrderSchema.parse({ items, guestName: `${pick(NAMES)} (demo)` });
  const result = await placeGuestOrder(env.slug, table.qrCodeToken, input, noCookie);
  return { text: `Table ${table.number} scanned the QR and ordered ${result.order.orderNumber}`, href: "/dashboard/approvals" };
}

export const approveOrder = (env: DemoEnv) => advance(env, "PENDING_APPROVAL", "APPROVED", "approved", "/kds");
export const startCooking = (env: DemoEnv) => advance(env, "APPROVED", "PREPARING", "is being prepared", "/kds");
export const markReady = (env: DemoEnv) => advance(env, "PREPARING", "READY", "is ready", "/kds");
export const serveOrder = (env: DemoEnv) => advance(env, "READY", "SERVED", "was served", "/dashboard/orders");

async function balances(env: DemoEnv) {
  const orders = await prisma.order.findMany({
    where: { restaurantId: env.restaurantId, status: "SERVED" },
    orderBy: { createdAt: "asc" },
    include: { payments: { where: { status: "SUCCEEDED" } } },
  });
  return orders
    .map((o) => ({ ...o, due: Number((Number(o.totalAmount) - o.payments.reduce((s, p) => s + Number(p.amount), 0)).toFixed(2)) }))
    .filter((o) => o.due > 0);
}

export async function takePayment(env: DemoEnv, share = 1): Promise<DemoEvent | null> {
  const order = (await balances(env))[0];
  if (!order) return null;
  const amount = Number((order.due * share).toFixed(2));
  const method = pick(["CASH", "CARD", "JAZZCASH", "EASYPAISA"] as const)!;
  await recordTablePayment(env.restaurantId, env.viewer.userId, { orderId: order.id, amount, tipAmount: 0, method, splitLabel: share < 1 ? "Part payment" : undefined });
  return { text: `Simulated ${method} payment of PKR ${amount} for ${order.orderNumber}`, href: "/dashboard/payments" };
}

export async function cleanTable(env: DemoEnv): Promise<DemoEvent | null> {
  const table = await prisma.table.findFirst({ where: { restaurantId: env.restaurantId, status: "NEEDS_CLEANING" } });
  if (!table) return null;
  await updateTableStatus(env.viewer, table.id, "AVAILABLE");
  return { text: `Table ${table.number} cleaned and free`, href: "/dashboard/floor" };
}

export async function callWaiter(env: DemoEnv, type: "WAITER_CALL" | "BILL" | "OTHER" = "WAITER_CALL", message = ""): Promise<DemoEvent | null> {
  const table = pick(await prisma.table.findMany({ where: { restaurantId: env.restaurantId, status: "OCCUPIED" } }));
  if (!table) return null;
  await createGuestServiceRequest(env.slug, table.qrCodeToken, guestServiceRequestSchema.parse({ type, message }), noCookie);
  return { text: `Table ${table.number}: ${type.replace("_", " ").toLowerCase()}`, href: "/dashboard/floor" };
}

export async function answerCall(env: DemoEnv): Promise<DemoEvent | null> {
  const request = await prisma.serviceRequest.findFirst({ where: { restaurantId: env.restaurantId, status: "OPEN" }, orderBy: { createdAt: "asc" }, include: { table: true } });
  if (!request) return null;
  await updateServiceRequestStatus(env.viewer, request.id, { status: "RESOLVED" });
  return { text: `Waiter attended table ${request.table.number}`, href: "/dashboard/floor" };
}

export async function makeReservation(env: DemoEnv, type: "RESERVATION" | "WAITLIST" = "WAITLIST", partySize = between(2, 4)): Promise<DemoEvent> {
  const later = new Date(Date.now() + between(2, 72) * 3_600_000);
  const local = new Date(later.getTime() + 5 * 3_600_000).toISOString().slice(0, 16);
  const input = createPublicBookingSchema.parse({
    type,
    partySize,
    guestName: `${pick(NAMES)} (demo)`,
    // The booking form validates the number, so a well-formed one that cannot exist is used.
    guestPhone: `+92300000${between(1000, 9999)}`,
    reservedFor: type === "RESERVATION" ? local : "",
  });
  await createPublicBooking(env.slug, input, () => undefined);
  return { text: `New ${type.toLowerCase()} for ${partySize}`, href: "/dashboard/bookings" };
}

export async function seatBooking(env: DemoEnv): Promise<DemoEvent | null> {
  const booking = await prisma.tableBooking.findFirst({ where: { restaurantId: env.restaurantId, status: "WAITING" }, orderBy: { createdAt: "asc" } });
  if (!booking) return null;
  await updateRestaurantBooking(env.restaurantId, booking.id, { status: "SEATED" });
  return { text: `${booking.guestName} seated from the waitlist`, href: "/dashboard/bookings" };
}

export async function newDelivery(env: DemoEnv): Promise<DemoEvent | null> {
  const items = await basket(env, 3);
  if (!items.length) return null;
  if (await deliveryReady()) {
    await placeDelivery(env, `${pick(NAMES)} (demo)`, items.map((i) => ({ ...i, quantity: i.quantity + 1 })));
    return { text: "New delivery order received", href: "/dashboard/delivery?tab=orders" };
  }
  const input = createDeliveryOrderSchema.parse({
    customerName: `${pick(NAMES)} (demo)`,
    customerPhone: demoPhone(between(1000, 9999)),
    deliveryAddress: "House 5, Demo Colony, Gujrat",
    items: items.map((i) => ({ ...i, quantity: i.quantity + 1 })),
  });
  await createDeliveryOrder(env.restaurantId, env.viewer.userId, input);
  return { text: "New delivery order received", href: "/dashboard/delivery" };
}

const NEXT_STEP = { PENDING: "PREPARING", PREPARING: "READY_FOR_PICKUP", READY_FOR_PICKUP: "ASSIGNED", ASSIGNED: "PICKED_UP", PICKED_UP: "ON_THE_WAY", ON_THE_WAY: "DELIVERED" } as const;

export async function moveDelivery(env: DemoEnv): Promise<DemoEvent | null> {
  if (await deliveryReady()) return moveTrips(env);
  const delivery = await prisma.delivery.findFirst({
    where: { restaurantId: env.restaurantId, status: { in: Object.keys(NEXT_STEP) as (keyof typeof NEXT_STEP)[] } },
    orderBy: { updatedAt: "asc" },
  });
  if (!delivery) return null;
  const status = NEXT_STEP[delivery.status as keyof typeof NEXT_STEP];
  let riderId = delivery.riderId;
  if (status === "ASSIGNED" && !riderId) {
    riderId = (await prisma.deliveryRider.findFirst({ where: { restaurantId: env.restaurantId, isActive: true, availability: "AVAILABLE" } }))?.id ?? null;
    if (!riderId) return null;
  }
  await updateDeliveryRecord(env.restaurantId, delivery.id, env.viewer.userId, { status, riderId });
  return { text: `${delivery.deliveryCode} is now ${status.replaceAll("_", " ").toLowerCase()}`, href: "/dashboard/delivery" };
}

export async function leaveReview(env: DemoEnv, rating = between(3, 5), comment = "Great food, will come again."): Promise<DemoEvent | null> {
  const order = await prisma.order.findFirst({
    where: { restaurantId: env.restaurantId, status: "COMPLETED", tableId: { not: null }, diningSessionId: { not: null }, reviews: { none: {} } },
    orderBy: { completedAt: "desc" },
    include: { table: true },
  });
  if (!order?.table) return null;
  const { review } = await submitGuestReview(env.slug, order.table.qrCodeToken, guestReviewSchema.parse({ rating, comment, orderId: order.id }), await browserOf(order));
  if (await cxReady()) await screenReviewSafely(review.id);
  return { text: `${rating}-star review from table ${order.table.number}`, href: "/dashboard/reviews" };
}

/** Weighted so orders keep flowing to completion instead of piling up. */
const STEPS: [number, (env: DemoEnv) => Promise<DemoEvent | null>][] = [
  [14, (env) => guestArrives(env)],
  [12, approveOrder],
  [11, startCooking],
  [11, markReady],
  [11, serveOrder],
  [11, (env) => takePayment(env)],
  [8, cleanTable],
  [4, (env) => callWaiter(env)],
  [4, answerCall],
  [3, (env) => makeReservation(env)],
  [2, seatBooking],
  [3, newDelivery],
  [6, moveDelivery],
  [2, (env) => leaveReview(env)],
];

const DELIVERY_STEPS: typeof STEPS = [[2, newDelivery], [8, moveDelivery]];

/** Performs one meaningful event, moving to another kind when one is not possible right now. */
export async function randomEvent(env: DemoEnv, deliveriesOnly = false): Promise<DemoEvent | null> {
  const remaining = deliveriesOnly ? [...DELIVERY_STEPS] : [...STEPS];
  while (remaining.length) {
    let roll = Math.random() * remaining.reduce((sum, [weight]) => sum + weight, 0);
    const index = remaining.findIndex(([weight]) => (roll -= weight) <= 0);
    const [[, step]] = remaining.splice(Math.max(0, index), 1);
    try {
      const event = await step(env);
      if (event) return event;
    } catch (error) {
      // A rule of the real flow refused it (for example, not enough stock).
      console.warn("Demo event skipped:", (error as Error).message);
    }
  }
  return null;
}
