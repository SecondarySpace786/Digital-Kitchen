import "server-only";
import { z } from "zod";
import { recordStaffActivitySafe } from "@/lib/activity";
import { AppError } from "@/lib/errors";
import type { HubHealth } from "@/lib/local-hub/cloud-protocol";
import { prisma } from "@/lib/prisma";
import { cachedFor } from "@/lib/tenant-cache";
import type { HubManager } from "./identity.service";
import { localHubReady, requireLocalHub } from "./ready";

export const OUTAGE_POLICIES = ["CONTINUE", "CONFIRM", "PAUSE"] as const;
export type OutagePolicy = (typeof OUTAGE_POLICIES)[number];
export const outageSettingsSchema = z.object({ outagePolicy: z.enum(OUTAGE_POLICIES), outageMinutes: z.number().int().min(2).max(120) });
export const DEFAULT_OUTAGE: z.infer<typeof outageSettingsSchema> = { outagePolicy: "CONTINUE", outageMinutes: 5 };

export async function outageSettings(restaurantId: string) {
  const row = await prisma.localHubSettings.findUnique({ where: { restaurantId } });
  return row ? { outagePolicy: row.outagePolicy as OutagePolicy, outageMinutes: row.outageMinutes } : DEFAULT_OUTAGE;
}

export async function saveOutageSettings(manager: HubManager, input: z.infer<typeof outageSettingsSchema>) {
  await requireLocalHub();
  const { restaurantId } = manager;
  await prisma.localHubSettings.upsert({ where: { restaurantId }, create: { ...input, restaurantId, updatedByName: manager.name }, update: { ...input, updatedByName: manager.name } });
  await recordStaffActivitySafe(prisma, { restaurantId, userId: manager.userId, action: `Changed what happens to online orders during an internet outage to ${input.outagePolicy.toLowerCase()} after ${input.outageMinutes} minutes`, entityType: "LocalHubSettings" });
}

const isResting = (health: unknown) => (health as HubHealth | null)?.resting === true;
/** A Hub reports at least once a minute while somebody works, and every ten minutes while nobody does. */
export const isHubOnline = (hub: { lastSeenAt: Date | null; health: unknown }, now = Date.now()) => !!hub.lastSeenAt && now - hub.lastSeenAt.getTime() < (isResting(hub.health) ? 12 * 60_000 : 150_000);

/** Since when the restaurant cannot be reached, if it has a Hub and that Hub has been silent for the agreed time. */
export async function outageOf(restaurantId: string, now = Date.now()): Promise<{ since: Date; policy: OutagePolicy } | null> {
  if (!(await localHubReady())) return null;
  const { hub, settings } = await cachedFor(restaurantId, "outage", 15_000, async () => {
    const [found, rules] = await Promise.all([prisma.localHub.findUnique({ where: { activeFor: restaurantId }, select: { lastSeenAt: true, health: true } }), outageSettings(restaurantId)]);
    return { hub: found, settings: rules };
  });
  const since = isResting(hub?.health) ? null : hub?.lastSeenAt;
  return since && now - since.getTime() > settings.outageMinutes * 60_000 ? { since, policy: settings.outagePolicy } : null;
}

/** For orders from guests who are not in the restaurant. Nothing they already have in their cart is lost. */
export async function assertReachableForOnlineOrders(restaurantId: string) {
  if ((await outageOf(restaurantId))?.policy === "PAUSE") throw new AppError("The restaurant has an internet problem and cannot receive online orders right now. Your cart stays as it is. Please try again in a few minutes, or call the restaurant.", 503, "RESTAURANT_OFFLINE");
}

/** The order is safe, but nobody in the restaurant can see it yet. Customers are told so instead of being promised a time. */
export const isConfirmationLate = async (restaurantId: string) => (await outageOf(restaurantId))?.policy === "CONFIRM";

/** For guests at a table, whose phone may have its own connection while the restaurant has none. */
export async function assertReachableForGuests(restaurantId: string) {
  if ((await outageOf(restaurantId))?.policy === "PAUSE") throw new AppError("Our internet connection is down, so the kitchen would not see this order. Please order with our staff. Your cart stays as it is.", 503, "RESTAURANT_OFFLINE");
}

/** Notes the silence once it ends, so the owner can see when and how long the restaurant was cut off. */
export async function recordContact(hub: { id: string; restaurantId: string; lastSeenAt: Date | null; health: unknown }, name: string, now: Date) {
  if (!hub.lastSeenAt || isResting(hub.health) || now.getTime() - hub.lastSeenAt.getTime() < 2 * 60_000) return;
  const { outageMinutes } = await outageSettings(hub.restaurantId);
  if (now.getTime() - hub.lastSeenAt.getTime() < outageMinutes * 60_000) return;
  await prisma.localHubEvent.create({ data: { restaurantId: hub.restaurantId, hubId: hub.id, kind: "OUTAGE", message: `${name} could not reach the cloud`, startedAt: hub.lastSeenAt, endedAt: now } });
}

/** Online orders that came in while nobody in the restaurant could see them, and still wait. */
export async function delayedOrders(restaurantId: string, minutes: number) {
  const outages = await prisma.localHubEvent.findMany({ where: { restaurantId, kind: "OUTAGE", startedAt: { gte: new Date(Date.now() - 86_400_000) } }, orderBy: { startedAt: "desc" }, take: 20 });
  const current = await outageOf(restaurantId);
  const spans = [...outages.map((o) => ({ from: o.startedAt, to: o.endedAt ?? new Date() })), ...(current ? [{ from: current.since, to: new Date() }] : [])];
  if (!spans.length) return [];
  const orders = await prisma.order.findMany({
    where: { restaurantId, status: "PENDING_APPROVAL", createdAt: { lte: new Date(Date.now() - minutes * 60_000) }, OR: spans.map((s) => ({ createdAt: { gte: s.from, lte: s.to } })) },
    orderBy: { createdAt: "asc" }, take: 50, select: { id: true, orderNumber: true, orderType: true, createdAt: true, guestName: true, totalAmount: true, table: { select: { number: true } } },
  });
  return orders.map((o) => ({ id: o.id, orderNumber: o.orderNumber, orderType: o.orderType, tableNumber: o.table?.number ?? null, createdAt: o.createdAt.toISOString(), guestName: o.guestName, total: Number(o.totalAmount) }));
}
