import "server-only";
import { getPublicAppUrl } from "@/lib/app-url";
import { renderDeliveryEmail, sendEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import type { DeliveryRules } from "./config.service";
import { lockDelivery, note, saveAt, SYSTEM } from "./job.service";

const RECENT_MS = 2 * 3_600_000;
const STEPS = ["ON_THE_WAY", "DELIVERED"] as const;

/** Tells customers who gave an email that the food left and that it arrived, each at most once. */
export async function emailCustomers(restaurantId: string, rules: DeliveryRules) {
  if (!rules.settings.customer.emails) return 0;
  const base = getPublicAppUrl();
  const news = await prisma.deliveryEvent.findMany({
    where: { restaurantId, kind: { in: [...STEPS] }, createdAt: { gte: new Date(Date.now() - RECENT_MS) }, delivery: { order: { guestEmail: { not: null } } } },
    orderBy: { createdAt: "asc" }, take: 50,
    select: { kind: true, deliveryId: true, delivery: { select: { customerName: true, events: { where: { kind: "EMAILED" }, select: { message: true } }, order: { select: { id: true, orderNumber: true, guestEmail: true } }, restaurant: { select: { name: true } } } } },
  });
  let sent = 0;
  for (const { kind, deliveryId, delivery } of news) {
    const delivered = kind === "DELIVERED";
    const message = delivered ? "Email: delivered" : "Email: on the way";
    if (delivery.events.some((e) => e.message === message)) continue;
    // Written before sending, under the delivery's lock, so two servers cannot both send it.
    const mine = await saveAt(async (tx) => {
      const locked = await lockDelivery(tx, restaurantId, deliveryId);
      if (await tx.deliveryEvent.count({ where: { deliveryId, kind: "EMAILED", message } })) return false;
      await note(tx, locked, { kind: "EMAILED", message, actor: SYSTEM });
      return true;
    });
    if (!mine) continue;
    const { order, restaurant, customerName } = delivery;
    const result = await sendEmail({
      ...renderDeliveryEmail({ restaurantName: restaurant.name, customerName, orderNumber: order.orderNumber, delivered, trackingUrl: base ? `${base}/delivery/track/${order.id}` : null }),
      restaurantId, to: order.guestEmail!, logTag: "EMAIL_DELIVERY",
    });
    if (result.sent) sent += 1;
  }
  return sent;
}
