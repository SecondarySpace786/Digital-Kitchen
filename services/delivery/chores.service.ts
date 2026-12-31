import "server-only";
import { prisma } from "@/lib/prisma";
import { raiseAlerts } from "@/services/cx/alert.service";
import { readRules, type DeliveryRules } from "./config.service";
import { purgeProofs } from "./confirm.service";
import { emailCustomers } from "./customer-email.service";
import { autoAssign, expireOffers } from "./dispatch.service";
import { purgePositions } from "./location.service";

/** Tells the kitchen side that a scheduled order is due. The order itself appears by its time, without this. */
async function announceScheduled(restaurantId: string) {
  const due = await prisma.deliveryJob.findMany({
    where: { restaurantId, releaseAt: { lte: new Date() }, releasedAt: null, leg: "WAITING", delivery: { order: { status: "APPROVED" } } },
    select: { id: true, deliveryId: true, delivery: { select: { order: { select: { orderNumber: true } } } } }, take: 100,
  });
  for (const job of due) {
    // Conditional update: a repeated or parallel run finds nothing left to announce.
    const { count } = await prisma.deliveryJob.updateMany({ where: { id: job.id, releasedAt: null }, data: { releasedAt: new Date() } });
    if (!count) continue;
    await raiseAlerts(restaurantId, [{
      key: `delivery-release:${job.id}`, audience: ["KITCHEN", "DELIVERY"], contextId: `delivery:${job.deliveryId}`, href: "/dashboard/kitchen",
      title: "Start a scheduled order", message: `Order ${job.delivery.order.orderNumber} is due in the kitchen now.`,
    }]);
  }
  return due.length;
}

async function warnAboutDelays(restaurantId: string) {
  const late = await prisma.deliveryJob.findMany({
    where: { restaurantId, closedAt: null, promisedTo: { lt: new Date(), gt: new Date(Date.now() - 6 * 3_600_000) }, leg: { in: ["WAITING", "PICKED_UP", "ON_THE_WAY", "ARRIVING"] }, delivery: { order: { status: { in: ["APPROVED", "PREPARING", "READY"] } } } },
    select: { deliveryId: true, delivery: { select: { order: { select: { orderNumber: true } } } } }, take: 50,
  });
  await raiseAlerts(restaurantId, late.map((j) => ({
    key: `delivery-late:${j.deliveryId}`, audience: ["MANAGEMENT" as const, "OWNER" as const], contextId: `delivery:${j.deliveryId}`, href: `/dashboard/delivery?tab=orders&open=${j.deliveryId}`,
    title: "A delivery is late", message: `Order ${j.delivery.order.orderNumber} has passed the time the customer was told.`,
  })));
  return late.length;
}

async function tidy(restaurantId: string, rules: DeliveryRules) {
  const { gps, confirm } = rules.settings;
  const [positions, proofs] = await Promise.all([purgePositions(restaurantId, gps.keepDays), purgeProofs(restaurantId, confirm.proofDays)]);
  return { positions, proofs: proofs.count };
}

/** Every step can be repeated without doing anything twice. */
export async function runDeliveryChores(restaurantId: string, options: { tidy?: boolean } = {}) {
  const rules = await readRules(restaurantId);
  const released = await announceScheduled(restaurantId);
  const expired = await expireOffers(restaurantId);
  const assigned = await autoAssign(restaurantId, rules);
  const late = await warnAboutDelays(restaurantId);
  await emailCustomers(restaurantId, rules);
  return { released, expired, assigned, late, ...(options.tidy ? await tidy(restaurantId, rules) : {}) };
}

export async function runAllDeliveryChores() {
  const { deliveryReady } = await import("./ready");
  if (!(await deliveryReady())) return { ready: false };
  const restaurants = await prisma.restaurant.findMany({ where: { isActive: true }, select: { id: true } });
  const totals = { restaurants: 0, failed: 0, released: 0, expired: 0, assigned: 0 };
  for (const { id } of restaurants) {
    try {
      const done = await runDeliveryChores(id, { tidy: true });
      totals.restaurants += 1;
      totals.released += done.released;
      totals.expired += done.expired;
      totals.assigned += done.assigned;
    } catch (error) {
      // One restaurant's problem must not stop the others.
      totals.failed += 1;
      console.error("[DELIVERY_CHORES_ERROR]", error instanceof Error ? error.name : "unknown");
    }
  }
  return { ready: true, ...totals };
}
