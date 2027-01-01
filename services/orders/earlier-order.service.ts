import "server-only";
import { AppError } from "@/lib/errors";
import { EARLIER_ARRIVED, type EarlierOrder } from "@/lib/cx/unconfirmed-send";
import { prisma } from "@/lib/prisma";

const idOf = (value: unknown) => (value as { id?: string } | null)?.id ?? null;

/**
 * A guest whose order got no answer may change the cart and order again. If the first one did arrive,
 * they hear about it before a second order is made. Only the browser that sent it knows its id.
 */
export async function refuseIfEarlierArrived(restaurantId: string, orderIds: string[]) {
  if (!orderIds.length) return;
  const order = await prisma.order.findFirst({ where: { restaurantId, id: { in: orderIds }, status: { not: "CANCELLED" } }, orderBy: { createdAt: "desc" }, include: { items: true } });
  if (!order) return;
  const details: EarlierOrder = {
    orderNumber: order.orderNumber,
    items: order.items.map((item) => ({
      menuItemId: item.menuItemId, comboDealId: item.comboDealId, quantity: item.quantity, notes: item.notes, variantId: idOf(item.selectedVariant),
      modifierIds: Array.isArray(item.selectedModifiers) ? item.selectedModifiers.flatMap((m) => idOf(m) ?? []) : [],
    })),
  };
  throw new AppError(`Your earlier order ${order.orderNumber} did arrive.`, 409, EARLIER_ARRIVED, details);
}
