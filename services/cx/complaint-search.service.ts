import "server-only";
import type { Prisma } from "@prisma/client";
import { can } from "@/lib/access";
import { CLOSED_COMPLAINTS } from "@/lib/cx/complaints";
import { customerCode, readCustomerCode } from "@/lib/cx/customer-code";
import { normalizePhone } from "@/lib/cx/recognition";
import { NotFoundError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { parseStructuredReviewComment } from "@/lib/review-comment";
import type { Viewer } from "./complaint.service";

const LIMIT = 6;
const DUPLICATE_DAYS = 7;
const DAY = 86_400_000;

const ORDER_ROW = {
  id: true, orderNumber: true, orderType: true, status: true, createdAt: true, guestName: true, customerId: true,
  customer: { select: { name: true, phone: true } }, table: { select: { number: true } }, delivery: { select: { deliveryCode: true, customerName: true, customerPhone: true } },
} satisfies Prisma.OrderSelect;

const orderRow = (o: Prisma.OrderGetPayload<{ select: typeof ORDER_ROW }>) => ({
  id: o.id, orderNumber: o.orderNumber, orderType: o.orderType, status: o.status, createdAt: o.createdAt.toISOString(),
  name: o.customer?.name ?? o.delivery?.customerName ?? o.guestName, tableNumber: o.table?.number ?? null, deliveryCode: o.delivery?.deliveryCode ?? null,
});

/** Contact details are shown in full only to people who may open customer profiles. */
const contactOf = (viewer: Viewer, value: string | null) => (!value || can(viewer, "customers.view") ? value : `•••${value.slice(-3)}`);

/** Finds a person, order or booking from whatever staff have to hand. With no text it lists the latest orders. */
export async function searchRelated(viewer: Viewer, text: string) {
  const { restaurantId } = viewer;
  const q = text.trim();
  if (!q) {
    const recent = await prisma.order.findMany({ where: { restaurantId }, orderBy: { createdAt: "desc" }, take: LIMIT, select: ORDER_ROW });
    return { customers: [], orders: recent.map(orderRow), bookings: [] };
  }
  const contains = { contains: q, mode: "insensitive" as const };
  const phone = normalizePhone(q);
  const byPhone = phone.length > 6 ? { contains: phone.slice(-7) } : null;
  const code = readCustomerCode(q);
  const table = q.replace(/^(table|t)[-\s#]*/i, "");

  const customers = await prisma.customer.findMany({
    where: { restaurantId, OR: [{ name: contains }, { email: contains }, ...(byPhone ? [{ phone: byPhone }] : []), ...(code ? [{ id: { endsWith: code } }] : []), { id: q }] },
    orderBy: { updatedAt: "desc" }, take: LIMIT, select: { id: true, name: true, phone: true, email: true, totalVisits: true },
  });
  const [orders, bookings] = await Promise.all([
    prisma.order.findMany({
      where: {
        restaurantId,
        OR: [
          { orderNumber: contains }, { guestName: contains }, { receipts: { some: { receiptNumber: contains } } },
          { delivery: { deliveryCode: contains } }, { delivery: { customerName: contains } }, ...(byPhone ? [{ delivery: { customerPhone: byPhone } }] : []),
          { customerId: { in: customers.map((c) => c.id) } },
          { diningSession: { tables: { some: { number: { equals: table, mode: "insensitive" } } } } },
        ],
      },
      orderBy: { createdAt: "desc" }, take: LIMIT, select: ORDER_ROW,
    }),
    prisma.tableBooking.findMany({
      where: { restaurantId, OR: [{ guestName: contains }, { id: { endsWith: q.toLowerCase() } }, ...(byPhone ? [{ guestPhone: byPhone }] : [])] },
      orderBy: { createdAt: "desc" }, take: LIMIT, select: { id: true, guestName: true, guestPhone: true, type: true, status: true, reservedFor: true, createdAt: true, tableNumber: true },
    }),
  ]);
  return {
    customers: customers.map((c) => ({ ...c, code: customerCode(c.id), phone: contactOf(viewer, c.phone), email: contactOf(viewer, c.email) })),
    orders: orders.map(orderRow),
    bookings: bookings.map((b) => ({ ...b, guestPhone: contactOf(viewer, b.guestPhone) })),
  };
}

/** Everything the complaint form can fill in from one order, and complaints it may repeat. */
export async function orderForComplaint(viewer: Viewer, orderId: string) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, restaurantId: viewer.restaurantId },
    select: {
      ...ORDER_ROW, guestEmail: true, customer: { select: { id: true, name: true, phone: true, email: true } },
      table: { select: { id: true, number: true, assignedWaiter: { select: { name: true } } } },
      items: { select: { id: true, nameSnapshot: true, quantity: true, menuItemId: true, kitchenStation: { select: { name: true } } } },
    },
  });
  if (!order) throw new NotFoundError("Order not found.");
  return {
    ...orderRow(order),
    customer: order.customer && { id: order.customer.id, code: customerCode(order.customer.id) },
    phone: contactOf(viewer, order.customer?.phone ?? order.delivery?.customerPhone ?? null),
    email: contactOf(viewer, order.customer?.email ?? order.guestEmail),
    waiter: order.table?.assignedWaiter?.name ?? null,
    items: order.items.map((i) => ({ id: i.id, name: i.nameSnapshot, quantity: i.quantity, menuItemId: i.menuItemId, station: i.kitchenStation?.name ?? null })),
    stations: [...new Set(order.items.flatMap((i) => i.kitchenStation?.name ?? []))],
  };
}

/** Recent complaints about the same order, or open ones from the same person in the same category. */
export async function findDuplicates(viewer: Viewer, input: { orderId?: string; customerId?: string; category?: string }) {
  if (!input.orderId && !input.customerId) return { complaints: [] };
  const rows = await prisma.complaint.findMany({
    where: {
      restaurantId: viewer.restaurantId,
      OR: [
        ...(input.orderId ? [{ orderId: input.orderId }] : []),
        ...(input.customerId ? [{ customerId: input.customerId, status: { notIn: CLOSED_COMPLAINTS }, createdAt: { gte: new Date(Date.now() - DUPLICATE_DAYS * DAY) }, category: input.category }] : []),
      ],
    },
    orderBy: { createdAt: "desc" }, take: 5,
    select: { id: true, reference: true, title: true, category: true, status: true, createdAt: true, createdById: true, assignedToId: true },
  });
  return {
    complaints: rows.map(({ createdById, assignedToId, ...row }) =>
      can(viewer, "complaints.view") || [createdById, assignedToId].includes(viewer.userId)
        ? { ...row, canOpen: true }
        : { id: row.id, reference: row.reference, title: null, category: row.category, status: row.status, createdAt: row.createdAt, canOpen: false }),
  };
}

/** Recent reviews for the form's Guest Review source, each with the complaint it already has. */
export async function searchReviews(viewer: Viewer, text: string) {
  const { restaurantId } = viewer;
  const contains = { contains: text.trim(), mode: "insensitive" as const };
  const rows = await prisma.review.findMany({
    where: { restaurantId, ...(text.trim() ? { OR: [{ comment: contains }, { customer: { name: contains } }, { order: { orderNumber: contains } }] } : {}) },
    orderBy: { createdAt: "desc" }, take: 12,
    select: { id: true, rating: true, comment: true, createdAt: true, order: { select: { orderNumber: true } }, customer: { select: { name: true } }, screening: { select: { categories: true, title: true, priority: true } } },
  });
  const complaints = await prisma.complaint.findMany({ where: { restaurantId, reviewId: { in: rows.map((r) => r.id) } }, select: { id: true, reference: true, reviewId: true } });
  return {
    reviews: rows.map((r) => {
      const said = parseStructuredReviewComment(r.comment);
      const complaint = complaints.find((c) => c.reviewId === r.id);
      return {
        id: r.id, rating: r.rating, text: said.writtenComment, createdAt: r.createdAt.toISOString(), orderNumber: r.order?.orderNumber ?? null, name: r.customer?.name ?? null,
        category: (r.screening?.categories as string[] | undefined)?.[0] ?? null, title: r.screening?.title ?? null, priority: r.screening?.priority ?? null,
        complaint: complaint ? { id: complaint.id, reference: complaint.reference } : null,
      };
    }),
  };
}

/** Dishes that can be offered free of charge right now. */
export async function freeDishes(viewer: Viewer) {
  const dishes = await prisma.menuItem.findMany({
    where: { restaurantId: viewer.restaurantId, isAvailable: true }, orderBy: { name: "asc" }, select: { id: true, name: true, basePrice: true, category: { select: { name: true } } },
  });
  return { dishes: dishes.map((d) => ({ id: d.id, name: d.name, category: d.category.name, price: Number(d.basePrice) })) };
}
