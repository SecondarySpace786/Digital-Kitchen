import "server-only";
import { cachedMenu, isOnOffer } from "@/services/menu-cache.service";
import { cachedFor } from "@/lib/tenant-cache";
import type { Prisma } from "@prisma/client";
import { can } from "@/lib/access";
import { sumMoney } from "@/lib/finance/money";
import { NotFoundError } from "@/lib/errors";
import { deliveryAreas, readRules } from "@/services/delivery/config.service";
import { mapConfig } from "@/services/delivery/maps.service";
import { deliveryReady } from "@/services/delivery/ready";
import { describeOptions } from "@/lib/order-options";
import { lineTotal } from "@/lib/pos/totals";
import type { SlipData } from "@/lib/pos/receipt";
import { LOCAL_ORDER_NUMBER_RE } from "@/lib/order-number";
import { prisma } from "@/lib/prisma";
import { orderScope, tableScope } from "@/lib/scope";
import { balanceDue, CLOSED_ORDER_STATUSES } from "@/lib/settlement";
import { LOYALTY_DISCOUNT_PERCENT, LOYALTY_REWARD_THRESHOLD } from "@/services/guest.service";
import { discountLines } from "@/services/loyalty/checkout.service";
import { cardIn } from "@/services/loyalty/members.service";
import { loyaltyReady } from "@/services/loyalty/ready";
import { offlineReady } from "@/services/offline/ready";
import { isSupervisor, type PosActor } from "./context";
import { listHolds } from "./hold.service";
import { getPosSettings } from "./settings.service";

const PAGE_SIZE = 20;

export function posPermissions(actor: PosActor) {
  return {
    create: can(actor, "orders.create"),
    pay: can(actor, "payments.process"),
    discount: can(actor, "payments.discount"),
    refund: can(actor, "payments.refund"),
    cancel: can(actor, "orders.cancel"),
    approve: can(actor, "orders.approve"),
    customers: can(actor, "customers.view", "customers.manage", "payments.process"),
    loyalty: can(actor, "customers.loyalty", "payments.discount"),
    settings: can(actor, "settings.manage"),
  };
}

const paidOf = (payments: { status: string; amount: Prisma.Decimal }[]) =>
  sumMoney(payments.filter((p) => p.status === "SUCCEEDED").map((p) => p.amount));

const tillMenu = (restaurantId: string) => cachedMenu(restaurantId, "till", async () => {
  const [categories, dishes, deals] = await Promise.all([
    prisma.menuCategory.findMany({
      where: { restaurantId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
    prisma.menuItem.findMany({
      where: { restaurantId },
      orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
      include: {
        variants: { orderBy: { sortOrder: "asc" } },
        modifiers: { orderBy: [{ groupName: "asc" }, { sortOrder: "asc" }] },
      },
    }),
    prisma.comboDeal.findMany({
      where: {
        restaurantId,
        isActive: true,
      },
      orderBy: { name: "asc" },
      include: { items: { include: { menuItem: { select: { name: true } } } } },
    }),
  ]);
  return { categories, dishes, deals };
});

/** What sells best changes slowly, so a till does not count a month of orders each time it refreshes. */
const bestSellers = (restaurantId: string) => cachedFor(restaurantId, "best-sellers", 10 * 60_000, () =>
  prisma.orderItem.groupBy({
    by: ["menuItemId"],
    where: { menuItemId: { not: null }, order: { restaurantId, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } } },
    _sum: { quantity: true },
    orderBy: { _sum: { quantity: "desc" } },
    take: 16,
  }));

export async function getPosData(actor: PosActor) {
  const restaurantId = actor.restaurantId;
  const [restaurant, { categories, dishes, deals }, tables, popular, holds, posSettings, drawer] = await Promise.all([
    prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: {
        id: true, name: true, address: true, phone: true, currency: true, timezone: true,
        taxRate: true, serviceChargeRate: true, taxLabel: true, taxRegistrationNumber: true, receiptFooterNote: true,
        deliverySettings: { select: { defaultFee: true, freeDeliveryThreshold: true } },
      },
    }),
    tillMenu(restaurantId),
    prisma.table.findMany({
      where: { restaurantId, isActive: true, ...tableScope(actor) },
      orderBy: [{ zone: "asc" }, { number: "asc" }],
      include: {
        assignedWaiter: { select: { name: true } },
        activeSession: { select: { id: true, guestCount: true, openedAt: true } },
        orders: {
          where: {
            status: { notIn: CLOSED_ORDER_STATUSES },
            OR: [{ diningSessionId: null }, { diningSession: { status: "OPEN" } }],
          },
          orderBy: { createdAt: "asc" },
          include: { payments: true },
        },
      },
    }),
    bestSellers(restaurantId),
    listHolds(restaurantId),
    getPosSettings(restaurantId),
    prisma.cashSession.findFirst({ where: { restaurantId, closedAt: null }, select: { cashierName: true } }),
  ]);
  const offers = await loyaltyReady();
  const happyHours = offers ? await prisma.loyaltyOffer.count({ where: { restaurantId, kind: "HAPPY_HOUR", isActive: true, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } }) : 0;
  const rules = (await deliveryReady()) ? await readRules(restaurantId) : null;
  const { deliverySettings, taxRate, serviceChargeRate, receiptFooterNote, ...profile } = restaurant;

  return {
    viewerId: actor.userId,
    supervisor: isSupervisor(actor),
    /** Selling without a connection needs somewhere to record the sale later. */
    offline: await offlineReady(),
    restaurant: {
      ...profile,
      footer: receiptFooterNote,
      taxLabel: restaurant.taxLabel ?? "Tax",
      taxRate: Number(taxRate),
      serviceRate: Number(serviceChargeRate),
      deliveryFee: Number(deliverySettings?.defaultFee ?? 0),
      freeDeliveryOver: deliverySettings?.freeDeliveryThreshold ? Number(deliverySettings.freeDeliveryThreshold) : null,
    },
    user: { name: actor.name },
    permissions: posPermissions(actor),
    loyalty: { threshold: LOYALTY_REWARD_THRESHOLD, percent: LOYALTY_DISCOUNT_PERCENT, offers, happyHour: happyHours > 0 },
    /** Set once zones and maps are available. */
    delivery: rules && { map: mapConfig(), pickup: rules.pickup, areas: deliveryAreas(rules) },
    settings: posSettings.settings,
    ready: posSettings.ready,
    drawerCashier: drawer?.cashierName ?? null,
    categories,
    dishes: dishes.map((dish) => ({
      id: dish.id,
      name: dish.name,
      imageUrl: dish.imageUrl,
      categoryId: dish.categoryId,
      basePrice: Number(dish.basePrice),
      prepTimeMinutes: dish.prepTimeMinutes,
      isAvailable: dish.isAvailable,
      isFeatured: dish.isFeatured,
      isVegetarian: dish.isVegetarian,
      createdAt: dish.createdAt.getTime(),
      variants: dish.variants.map((v) => ({ id: v.id, name: v.name, priceDelta: Number(v.priceDelta) })),
      modifiers: dish.modifiers.map((m) => ({
        id: m.id, name: m.name, groupName: m.groupName, isRequired: m.isRequired, maxSelect: m.maxSelect,
        priceDelta: Number(m.priceDelta),
      })),
    })),
    combos: deals.filter((deal) => isOnOffer(deal)).map((combo) => ({
      id: combo.id,
      name: combo.name,
      price: Number(combo.comboPrice),
      originalPrice: Number(combo.originalPrice),
      contents: combo.items.map((i) => `${i.quantity}x ${i.menuItem.name}`).join(" + "),
    })),
    popularIds: popular.flatMap((row) => row.menuItemId ?? []),
    tables: tables.map((table) => ({
      id: table.id,
      number: table.number,
      zone: table.zone,
      capacity: table.capacity,
      status: table.status,
      waiter: table.assignedWaiter?.name ?? null,
      guests: table.activeSession?.guestCount ?? null,
      openedAt: table.activeSession?.openedAt.toISOString() ?? null,
      orders: table.orders.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        total: Number(order.totalAmount),
        balance: balanceDue(Number(order.totalAmount), paidOf(order.payments)),
        awaitingReview: order.payments.some((p) => p.status === "PENDING"),
        fromGuest: Boolean(order.guestKey),
      })),
    })),
    holds,
  };
}

export type PosData = Awaited<ReturnType<typeof getPosData>>;

export async function searchCustomers(actor: PosActor, query: string) {
  const card = query && (await loyaltyReady()) ? cardIn(query) : null;
  const match = { contains: query, mode: "insensitive" as const };
  return prisma.customer.findMany({
    where: { restaurantId: actor.restaurantId, ...(card ? { membership: { cardToken: card } } : query ? { OR: [{ name: match }, { phone: match }, { email: match }] } : {}) },
    orderBy: { updatedAt: "desc" },
    take: 25,
    select: { id: true, name: true, phone: true, email: true, loyaltyPoints: true, totalVisits: true },
  });
}

const HISTORY_FILTERS: Record<string, Prisma.OrderWhereInput> = {
  all: {},
  open: { status: { notIn: CLOSED_ORDER_STATUSES } },
  completed: { status: "COMPLETED" },
  cancelled: { status: "CANCELLED" },
  refunded: { payments: { some: { status: "REFUNDED" } } },
};

export async function getHistory(actor: PosActor, query: { q: string; filter: string; page: number; today: boolean }) {
  const match = { contains: query.q.replace(/^#/, ""), mode: "insensitive" as const };
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const where: Prisma.OrderWhereInput = {
    restaurantId: actor.restaurantId,
    AND: [
      orderScope(actor),
      HISTORY_FILTERS[query.filter] ?? {},
      query.today ? { createdAt: { gte: startOfDay } } : {},
      query.q
        ? { OR: [{ orderNumber: match }, ...(LOCAL_ORDER_NUMBER_RE.test(query.q.toUpperCase()) ? [{ notes: { contains: query.q.toUpperCase() } }] : []), { guestName: match }, { table: { number: match } }, { receipts: { some: { receiptNumber: match } } }] }
        : {},
    ],
  };
  const [total, orders] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        table: { select: { number: true } },
        payments: { orderBy: { createdAt: "asc" } },
        items: { include: { kitchenStation: { select: { name: true } } } },
      },
    }),
  ]);
  return {
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    orders: orders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      orderType: order.orderType,
      status: order.status,
      tableNumber: order.table?.number ?? null,
      customer: order.guestName,
      total: Number(order.totalAmount),
      balance: order.status === "CANCELLED" ? 0 : balanceDue(Number(order.totalAmount), paidOf(order.payments)),
      createdAt: order.createdAt.toISOString(),
      payments: order.payments.map((p) => ({ id: p.id, method: p.method, status: p.status, amount: Number(p.totalPaid) })),
      items: order.items.map((item) => ({
        name: item.nameSnapshot,
        quantity: item.quantity,
        notes: item.notes,
        options: describeOptions(item.selectedVariant, item.selectedModifiers),
        station: item.kitchenStation?.name ?? null,
      })),
    })),
  };
}

export type PosHistory = Awaited<ReturnType<typeof getHistory>>;

/** One printable slip for the orders settled together, built from what was stored, not from the live menu. */
export async function getSlip(actor: PosActor, orderIds: string[]): Promise<SlipData> {
  const [restaurant, orders] = await Promise.all([
    prisma.restaurant.findUniqueOrThrow({ where: { id: actor.restaurantId } }),
    prisma.order.findMany({
      where: { id: { in: orderIds }, restaurantId: actor.restaurantId, AND: orderScope(actor) },
      orderBy: { createdAt: "asc" },
      include: {
        items: { orderBy: { createdAt: "asc" } },
        table: { select: { number: true } },
        payments: { where: { status: "SUCCEEDED" }, orderBy: { createdAt: "asc" } },
        receipts: { orderBy: { createdAt: "desc" } },
      },
    }),
  ]);
  if (!orders.length) throw new NotFoundError("Order not found.");

  const payments = orders.flatMap((o) => o.payments);
  const latest = orders.flatMap((o) => o.receipts).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  const payload = (latest?.payload ?? {}) as { cashier?: string; cashReceived?: number; change?: number };
  const sum = (pick: (order: (typeof orders)[number]) => Prisma.Decimal) => sumMoney(orders.map(pick));
  const total = sum((o) => o.totalAmount);

  return {
    restaurant: {
      name: restaurant.name,
      address: restaurant.address,
      phone: restaurant.phone,
      taxRegistrationNumber: restaurant.taxRegistrationNumber,
      footer: restaurant.receiptFooterNote,
      taxLabel: restaurant.taxLabel ?? "Tax",
    },
    currency: restaurant.currency,
    receiptNumber: latest?.receiptNumber ?? null,
    orderNumber: orders.map((o) => o.orderNumber).join(", "),
    orderType: orders[0].orderType,
    tableNumber: orders[0].table?.number ?? null,
    cashier: payload.cashier ?? null,
    customer: orders[0].guestName,
    date: (latest?.createdAt ?? orders[0].createdAt).toLocaleString("en-GB", { timeZone: restaurant.timezone }),
    items: orders.flatMap((o) =>
      o.items.map((item) => ({
        name: item.nameSnapshot,
        options: describeOptions(item.selectedVariant, item.selectedModifiers),
        notes: item.notes,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        total: lineTotal(Number(item.unitPrice), item.quantity),
      })),
    ),
    subtotal: sum((o) => o.subtotal),
    discount: sum((o) => o.discountAmount),
    discounts: await discountLines(orders.map((o) => o.id)),
    tax: sum((o) => o.taxAmount),
    serviceCharge: sum((o) => o.serviceCharge),
    deliveryFee: sum((o) => o.deliveryFee),
    total,
    tip: sumMoney(payments.map((p) => p.tipAmount)),
    payments: payments.map((p) => ({ method: p.method, amount: Number(p.totalPaid), label: p.splitLabel })),
    balance: balanceDue(total, sumMoney(payments.map((p) => p.amount))),
    cashReceived: payload.cashReceived,
    change: payload.change,
  };
}
