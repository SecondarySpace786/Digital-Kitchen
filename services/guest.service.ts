import "server-only";
import { cachedMenu, isOnOffer } from "@/services/menu-cache.service";
import { cachedFor } from "@/lib/tenant-cache";
import { inBackground } from "@/lib/background";
import { createHash, randomUUID } from "node:crypto";
import { billTotals } from "@/lib/bill-totals";
import { Prisma, type OrderStatus, type PaymentMethod, type ServiceRequestDetail } from "@prisma/client";
import { canMoveRequest, kindOfType, REAL_REQUEST, REQUEST_KIND_META, STAGE_OF_STATUS, type RequestKind, type RequestStage } from "@/lib/cx/service-requests";
import { parseCxSettings } from "@/lib/cx/settings";
import { roundMoney, sumMoney } from "@/lib/finance/money";
import { isOpenNow } from "@/lib/restaurant-hours";
import { lineTotal } from "@/lib/pos/totals";
import { assertOpenForGuests } from "@/services/organization/guests";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppAlert } from "@/lib/whatsapp";
import { AppError, ConflictError, NotFoundError } from "@/lib/errors";
import { orderIdFor } from "@/lib/order-id";
import { refuseIfEarlierArrived } from "@/services/orders/earlier-order.service";
import { issueOrderNumber } from "@/services/orders/order-number.service";
import { createGuestPass, guestAccessState, guestCookieName, readGuestPass } from "@/lib/guest-access";
import { balanceDue, CLOSED_ORDER_STATUSES } from "@/lib/settlement";
import { linkCustomer } from "@/services/cx/customer-link.service";
import { phoneCodesAvailable, provenIdentity, readGuestIdentity } from "@/services/cx/identity.service";
import { menuInsight } from "@/services/cx/menu-insight.service";
import { cxReady, requireCx } from "@/services/cx/ready";
import { guestContextId, recognize } from "@/services/cx/recognition.service";
import { queueScreening, reviewEdited } from "@/services/cx/review-complaint.service";
import { assertChosen, holdBenefits, priceBenefits, priceCart } from "@/services/loyalty/checkout.service";
import { expiryFor, post, readProgram } from "@/services/loyalty/ledger.service";
import { loyaltyReadyIn } from "@/services/loyalty/ready";
import { assertReachableForGuests } from "@/services/local-hub/outage.service";
import { ensureSession, lockTable } from "@/services/dining-session.service";
import type {
  GuestGameActionInput,
  GuestGameCreateInput,
  GuestOrderInput,
  GuestPaymentInput,
  GuestReviewInput,
  GuestServiceRequestInput,
} from "@/lib/validations/guest";

export const LOYALTY_REWARD_THRESHOLD = 50;
export const LOYALTY_DISCOUNT_PERCENT = 15;

export function assertAcceptedMethod(accepted: string[], method: PaymentMethod) {
  if (accepted.length && !accepted.includes(method)) {
    throw new AppError("This restaurant does not accept that payment method.", 400, "METHOD_NOT_ACCEPTED");
  }
}

async function resolveActiveTableByToken(slug: string, qrToken: string) {
  const restaurantQuery = prisma.restaurant.findFirst({
    where: { slug, isActive: true },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      phone: true,
      address: true,
      currency: true,
      openingTime: true,
      closingTime: true,
      openingDays: true,
      wifiSsid: true,
      wifiPassword: true,
      guestGuideImages: true,
      taxRate: true,
      serviceChargeRate: true,
      aiMenuEnabled: true,
      publicReviewsEnabled: true,
      whatsappAlertPhone: true,
      alertNewOrder: true,
      alertWaiterCall: true,
      acceptedPaymentMethods: true,
      bankAccountTitle: true,
      bankIban: true,
      easypaisaNumber: true,
      jazzcashNumber: true,
      tableAccessMode: true,
      sharedTableOrders: true,
      logoUrl: true,
      coverImageUrl: true,
      timezone: true,
      alertThresholds: true,
    },
  });

  const tableQuery = prisma.table.findFirst({
    where: {
      qrCodeToken: qrToken,
      isActive: true,
      restaurant: { slug, isActive: true },
    },
    select: {
      id: true,
      number: true,
      name: true,
      capacity: true,
      status: true,
      zone: true,
      activeSession: { select: { id: true, joinCode: true } },
    },
  });

  const [restaurant, table] = await Promise.all([restaurantQuery, tableQuery]);

  if (!restaurant) {
    throw new NotFoundError("Restaurant not found or currently inactive.");
  }
  if (!table) {
    throw new NotFoundError("This table QR code is invalid or no longer active.");
  }

  return {
    restaurant,
    cx: parseCxSettings(restaurant.alertThresholds),
    table: {
      id: table.id,
      tableNumber: table.number,
      label: table.name,
      capacity: table.capacity,
      status: table.status,
      zone: table.zone,
    },
    session: table.activeSession,
  };
}

/** Reads a request cookie by name, from a route or a server component. */
export type CookieReader = (name: string) => string | undefined;

/** The scanning browser's relationship to whoever is seated at the table now. */
export async function resolveGuest(slug: string, qrToken: string, readCookie: CookieReader) {
  const found = await resolveActiveTableByToken(slug, qrToken);
  const { restaurant, table, session } = found;
  const pass = readGuestPass(readCookie(guestCookieName(table.id)), table.id);

  const passSessionIds = pass ? [pass.sessionId] : [];
  if (pass && pass.sessionId !== session?.id) {
    const earlier = await prisma.diningSession.findUnique({
      where: { id: pass.sessionId },
      select: { mergedIntoId: true },
    });
    if (earlier?.mergedIntoId) passSessionIds.push(earlier.mergedIntoId);
  }

  const removed = pass
    ? await prisma.diningSession.count({
        where: { id: { in: [...passSessionIds, ...(session ? [session.id] : [])] }, revokedGuestKeys: { has: pass.guestKey } },
      })
    : 0;
  const access = removed
    ? "ENDED"
    : guestAccessState({
        mode: restaurant.tableAccessMode,
        sessionId: session?.id ?? null,
        passSessionIds,
      });
  return {
    ...found,
    access,
    guestKey: pass?.guestKey,
    /** Visits this browser really took part in, for reading its own past orders. */
    ownSessionIds: removed ? [] : passSessionIds,
  };
}

const ACCESS_ERRORS = {
  CODE: ["Enter the table code from our staff to order.", "TABLE_CODE_REQUIRED"],
  STAFF: ["Please ask our staff to start your table before ordering.", "TABLE_NOT_ACTIVATED"],
  ENDED: [
    "Your dining session has ended. Please scan the table QR code again or contact a staff member for assistance.",
    "VISIT_ENDED",
  ],
} as const;

export function assertGuestAccess(access: string) {
  const error = ACCESS_ERRORS[access as keyof typeof ACCESS_ERRORS];
  if (error) throw new AppError(error[0], 403, error[1]);
}

/** Joins the current visit, returning the pass to store in the guest's browser. */
export async function joinGuestVisit(slug: string, qrToken: string, code: string | undefined, readCookie: CookieReader) {
  const { restaurant, table, session } = await resolveActiveTableByToken(slug, qrToken);
  const mode = restaurant.tableAccessMode;

  if (!session) {
    assertGuestAccess(mode === "OPEN" ? "OPEN" : "STAFF");
    return { tableId: table.id, pass: null };
  }
  if (mode === "CODE" && code?.trim() !== session.joinCode) {
    if (!code) return { tableId: table.id, pass: null };
    throw new AppError("That table code is not correct.", 403, "WRONG_TABLE_CODE");
  }
  // A phone that already belongs to this visit keeps its pass, so its group, cart and orders stay with it.
  const current = readGuestPass(readCookie(guestCookieName(table.id)), table.id);
  const member = current?.sessionId === session.id
    && (await prisma.diningSession.count({ where: { id: session.id, NOT: { revokedGuestKeys: { has: current.guestKey } } } })) > 0;
  const pass = createGuestPass(session.id, table.id, member ? current.guestKey : undefined);
  const verified = await readGuestIdentity(restaurant.id, readCookie);
  if (verified) {
    await recognize(
      restaurant.id,
      { contextType: "GUEST", contextId: guestContextId(session.id, pass.guestKey), sessionId: session.id, channel: "QR_TABLE", label: verified.name },
      provenIdentity(verified)
    );
  }
  return { tableId: table.id, pass };
}

function serializeOrder(order: {
  id: string;
  orderNumber: string;
  status: string;
  priority: string;
  guestName: string | null;
  guestEmail: string | null;
  subtotal: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  serviceCharge: Prisma.Decimal;
  discountAmount?: Prisma.Decimal;
  tipAmount?: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  notes: string | null;
  createdAt: Date;
  completedAt?: Date | null;
  approvedAt?: Date | null;
  readyAt?: Date | null;
  servedAt?: Date | null;
  payments?: Array<{
    id: string;
    amount: Prisma.Decimal;
    tipAmount: Prisma.Decimal;
    totalPaid: Prisma.Decimal;
    method: string;
    splitLabel: string | null;
    createdAt: Date;
  }>;
  items: Array<{
    id: string;
    nameSnapshot: string;
    unitPrice: Prisma.Decimal;
    quantity: number;
    selectedVariant: Prisma.JsonValue;
    selectedModifiers: Prisma.JsonValue;
    notes: string | null;
    status: string;
    startedAt?: Date | null;
    readyAt?: Date | null;
    menuItem?: { prepTimeMinutes: number } | null;
  }>;
}) {
  const totalAmount = Number(order.totalAmount);
  const paidAmount = Number(
    (order.payments ?? [])
      .reduce((sum, p) => sum + Number(p.amount), 0)
      .toFixed(2)
  );
  const remainingAmount = Number(Math.max(0, totalAmount - paidAmount).toFixed(2));

  // Only the kitchen's own preparation times are used, counted from staff approval.
  const estimatedPrepMinutes = Math.max(0, ...order.items.map((item) => item.menuItem?.prepTimeMinutes ?? 0));
  const cooking = order.approvedAt && !order.readyAt && estimatedPrepMinutes > 0;
  const estimatedReadyAt = cooking
    ? new Date(order.approvedAt!.getTime() + estimatedPrepMinutes * 60_000).toISOString()
    : null;

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    priority: order.priority,
    guestName: order.guestName,
    guestEmail: order.guestEmail,
    subtotal: Number(order.subtotal),
    taxAmount: Number(order.taxAmount),
    serviceCharge: Number(order.serviceCharge),
    discountAmount: Number(order.discountAmount ?? 0),
    tipAmount: Number(order.tipAmount ?? 0),
    totalAmount,
    paidAmount,
    remainingAmount,
    estimatedPrepMinutes,
    estimatedReadyAt,
    approvedAt: order.approvedAt ? order.approvedAt.toISOString() : null,
    readyAt: order.readyAt ? order.readyAt.toISOString() : null,
    servedAt: order.servedAt ? order.servedAt.toISOString() : null,
    completedAt: order.completedAt ? order.completedAt.toISOString() : null,
    payments: (order.payments ?? []).map((p) => ({
      id: p.id,
      amount: Number(p.amount),
      tipAmount: Number(p.tipAmount),
      totalPaid: Number(p.totalPaid),
      method: p.method,
      splitLabel: p.splitLabel,
      createdAt: p.createdAt.toISOString(),
    })),
    notes: order.notes,
    createdAt: order.createdAt.toISOString(),
    items: order.items.map((item) => ({
      id: item.id,
      nameSnapshot: item.nameSnapshot,
      unitPrice: Number(item.unitPrice),
      quantity: item.quantity,
      selectedVariant: item.selectedVariant,
      selectedModifiers: item.selectedModifiers,
      notes: item.notes,
      status: item.status,
      startedAt: item.startedAt?.toISOString() ?? null,
      readyAt: item.readyAt?.toISOString() ?? null,
    })),
  };
}

/**
 * Loads full customer-facing restaurant menu, combos, table metadata, Wi-Fi info,
 * and live orders/service requests for a scanned QR table token.
 */
function groupBy<T>(rows: T[], keyOf: (row: T) => string | null) {
  const grouped = new Map<string | null, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }
  return grouped;
}

/** The menu as guests see it, kept until somebody changes it. */
const guestMenu = (restaurantId: string) => cachedMenu(restaurantId, "guest", async () => {
  const menuDish = { restaurantId };
  const [categories, items, variants, modifiers, combos] = await Promise.all([
    prisma.menuCategory.findMany({
      where: { restaurantId: restaurantId, isActive: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        description: true,
      },
    }),
    prisma.menuItem.findMany({
      where: menuDish,
      orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
      include: {
        category: { select: { id: true, name: true } },
      },
    }),
    prisma.menuItemVariant.findMany({
      where: { menuItem: menuDish },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.menuItemModifier.findMany({
      where: { menuItem: menuDish },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.comboDeal.findMany({
      where: {
        restaurantId: restaurantId,
        isActive: true,
      },
      orderBy: { createdAt: "desc" },
      include: {
        items: {
          include: {
            menuItem: { select: { id: true, name: true, isAvailable: true } },
          },
        },
      },
    }),
  ]);
  return { categories, items, variants, modifiers, combos };
});

export async function getGuestTableExperience(
  slug: string,
  qrToken: string,
  readCookie: CookieReader
) {
  const { restaurant, table, session, access, guestKey, cx, ownSessionIds } = await resolveGuest(slug, qrToken, readCookie);
  const cxTables = await cxReady();
  const identity = await readGuestIdentity(restaurant.id, readCookie);
  // Only members of the current visit see its orders and requests.
  const visitId = access === "MEMBER" ? session!.id : null;
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const visitOrders = { restaurantId: restaurant.id, diningSessionId: visitId ?? "" };
  // Unless sharing is switched on, a guest sees their own orders and those staff entered.
  const inGroup = visitId && cxTables
    ? await prisma.guestParticipant.count({ where: { sessionId: visitId, guestKey: guestKey ?? "", status: "ACTIVE" } })
    : 0;
  const openOrder: Prisma.OrderWhereInput = {
    ...visitOrders,
    ...(restaurant.sharedTableOrders
      ? {}
      : { OR: [{ guestKey: guestKey ?? "" }, { guestKey: null }, ...(inGroup ? [{ itemShares: { some: {} } }] : [])] }),
    status: { notIn: ["COMPLETED", "CANCELLED"] as OrderStatus[] },
  };

  const visitStart = visitId
    ? (await prisma.diningSession.findUniqueOrThrow({ where: { id: visitId }, select: { openedAt: true } })).openedAt
    : new Date();

  const [
    { categories, items, variants, modifiers, combos: deals },
    openOrders,
    orderItems,
    orderPayments,
    serviceRequests,
    reviews,
    reviewAgg,
    gameSessions,
    todayOrderItemGroups,
  ] = await Promise.all([
      guestMenu(restaurant.id),
      prisma.order.findMany({
        where: openOrder,
        orderBy: { createdAt: "desc" },
      }),
      prisma.orderItem.findMany({
        where: { order: openOrder },
        orderBy: { createdAt: "asc" },
        include: { menuItem: { select: { prepTimeMinutes: true } } },
      }),
      prisma.payment.findMany({
        where: { order: openOrder, status: { in: ["SUCCEEDED", "PENDING"] } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.serviceRequest.findMany({
        where: {
          restaurantId: restaurant.id,
          tableId: visitId ? table.id : "",
          status: { in: ["OPEN", "ACKNOWLEDGED"] },
          ...REAL_REQUEST,
          // Requests left by an earlier party are not this guest's business.
          createdAt: { gte: visitStart },
        },
        ...(cxTables ? { include: { detail: true } } : {}),
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.review.findMany({
        where: { restaurantId: restaurant.id },
        orderBy: { createdAt: "desc" },
        take: 8,
        include: {
          table: { select: { number: true } },
          customer: { select: { name: true } },
        },
      }),
      prisma.review.aggregate({
        where: { restaurantId: restaurant.id },
        _avg: { rating: true },
        _count: { rating: true },
      }),
      prisma.gameSession.findMany({
        where: {
          restaurantId: restaurant.id,
          OR: [
            // Games of earlier parties at this table are not shown.
            { hostTableId: table.id, updatedAt: { gte: visitStart } },
            { guestTableId: table.id, updatedAt: { gte: visitStart } },
            { mode: "CROSS_TABLE", status: "WAITING" },
          ],
        },
        orderBy: { updatedAt: "desc" },
        take: 30,
        include: {
          hostTable: { select: { id: true, number: true } },
          guestTable: { select: { id: true, number: true } },
        },
      }),
      cachedFor(restaurant.id, "sold-today", 60_000, () => prisma.orderItem.groupBy({
        by: ["menuItemId"],
        where: {
          menuItemId: { not: null },
          order: {
            restaurantId: restaurant.id,
            createdAt: { gte: startOfDay },
            status: { not: "CANCELLED" },
          },
        },
        _sum: { quantity: true },
      })),
    ]);

  const insight = await menuInsight(restaurant.id);
  const combos = deals.filter((deal) => isOnOffer(deal));
  const variantsByItem = groupBy(variants, (v) => v.menuItemId);
  const modifiersByItem = groupBy(modifiers, (m) => m.menuItemId);
  const itemsByOrder = groupBy(orderItems, (item) => item.orderId);
  const paymentsByOrder = groupBy(orderPayments, (payment) => payment.orderId);
  const past = guestKey && ownSessionIds.length
    ? await prisma.order.findMany({
        where: { restaurantId: restaurant.id, diningSessionId: { in: ownSessionIds }, guestKey, status: { in: CLOSED_ORDER_STATUSES } },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { items: { orderBy: { createdAt: "asc" } }, payments: { where: { status: "SUCCEEDED" } }, receipts: { select: { id: true, receiptNumber: true, paymentId: true } } },
      })
    : [];
  const ownReceipts = guestKey
    ? await prisma.digitalReceipt.findMany({
        where: { orderId: { in: openOrders.filter((o) => o.guestKey === guestKey).map((o) => o.id) } },
        select: { id: true, receiptNumber: true, orderId: true },
      })
    : [];
  const activeOrders = openOrders.map((order) => {
    const payments = paymentsByOrder.get(order.id) ?? [];
    const pending = payments.filter((p) => p.status === "PENDING" && p.provider === "GUEST_SELF_PAY");
    const mine = Boolean(guestKey) && order.guestKey === guestKey;
    return {
      ...serializeOrder({
        ...order,
        items: itemsByOrder.get(order.id) ?? [],
        payments: payments.filter((p) => p.status === "SUCCEEDED"),
      }),
      mine,
      receipts: ownReceipts.filter((receipt) => receipt.orderId === order.id).map(({ id, receiptNumber }) => ({ id, receiptNumber })),
      ...(mine ? {} : { guestEmail: null, notes: null, payments: [] }),
      pendingAmount: pending.reduce((sum, p) => sum + Number(p.amount), 0),
    };
  });

  // The whole table's total, without saying who ordered what.
  const tableBill = visitId
    ? await prisma.order.aggregate({
        where: { ...visitOrders, status: { not: "CANCELLED" } },
        _sum: { totalAmount: true },
      })
    : null;

  const todayItemCountMap = new Map<string, number>();
  for (const grp of todayOrderItemGroups) {
    if (grp.menuItemId) {
      todayItemCountMap.set(grp.menuItemId, grp._sum.quantity ?? 0);
    }
  }

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      slug: restaurant.slug,
      description: restaurant.description,
      phone: restaurant.phone,
      address: restaurant.address,
      currency: restaurant.currency,
      wifiSsid: restaurant.wifiSsid,
      wifiPassword: restaurant.wifiPassword,
      guestGuideImages: Array.isArray(restaurant.guestGuideImages)
        ? (restaurant.guestGuideImages as Array<{
            url: string;
            publicId?: string | null;
            caption?: string;
          }>).filter((img) => img && typeof img.url === "string" && img.url)
        : [],
      taxRate: Number(restaurant.taxRate),
      serviceChargeRate: Number(restaurant.serviceChargeRate),
      aiMenuEnabled: restaurant.aiMenuEnabled,
      publicReviewsEnabled: restaurant.publicReviewsEnabled,
      logoUrl: restaurant.logoUrl,
      coverImageUrl: restaurant.coverImageUrl,
      openingTime: restaurant.openingTime,
      closingTime: restaurant.closingTime,
      openingDays: restaurant.openingDays,
      isOpenNow: isOpenNow(restaurant),
      paymentMethods: restaurant.acceptedPaymentMethods,
      paymentInfo: {
        bankAccountTitle: restaurant.bankAccountTitle,
        bankIban: restaurant.bankIban,
        easypaisaNumber: restaurant.easypaisaNumber,
        jazzcashNumber: restaurant.jazzcashNumber,
      },
    },
    cx: { ...cx, groupOrderingEnabled: cx.groupOrderingEnabled && cxTables, complaintsEnabled: cx.complaintsEnabled && cxTables },
    identity: identity && { name: identity.name, channel: identity.channel, contact: identity.contact, remembered: identity.remembered, linked: !!identity.customerId, preference: identity.preference },
    phoneCodes: phoneCodesAvailable(),
    pastOrders: past.map((order) => ({ ...serializeOrder(order), receipts: order.receipts.map(({ id, receiptNumber }) => ({ id, receiptNumber })) })),
    access,
    tableTotal: Number(tableBill?._sum.totalAmount ?? 0),
    table,
    categories,
    items: items.map((item) => ({
      id: item.id,
      categoryId: item.categoryId,
      categoryName: item.category.name,
      name: item.name,
      description: item.description,
      basePrice: Number(item.basePrice),
      imageUrl: item.imageUrl,
      allergens: cx.showIngredientsAndAllergens ? item.allergens : [],
      spiceLevel: item.spiceLevel,
      prepTimeMinutes: cx.showPrepTime ? item.prepTimeMinutes : 0,
      isVegetarian: item.isVegetarian,
      isVegan: item.isVegan,
      isGlutenFree: item.isGlutenFree,
      isFeatured: item.isFeatured,
      isAvailable: item.isAvailable,
      ingredients: cx.showIngredientsAndAllergens ? (insight.ingredients.get(item.id) ?? []) : [],
      soldRecently: insight.sold.get(item.id) ?? 0,
      orderedWith: insight.together.get(item.id) ?? [],
      todayOrdersCount: todayItemCountMap.get(item.id) ?? 0,
      variants: (variantsByItem.get(item.id) ?? []).map((v) => ({
        id: v.id,
        name: v.name,
        priceDelta: Number(v.priceDelta),
        isDefault: v.isDefault,
      })),
      modifiers: (modifiersByItem.get(item.id) ?? []).map((m) => ({
        id: m.id,
        groupName: m.groupName,
        name: m.name,
        priceDelta: Number(m.priceDelta),
        isRequired: m.isRequired,
        maxSelect: m.maxSelect,
      })),
    })),
    combos: combos.map((combo) => ({
      id: combo.id,
      name: combo.name,
      description: combo.description,
      comboPrice: Number(combo.comboPrice),
      originalPrice: Number(combo.originalPrice),
      badgeText: combo.badgeText,
      imageUrl: combo.imageUrl,
      isAvailable: combo.items.every((ci) => ci.menuItem.isAvailable),
      items: combo.items.map((ci) => ({
        menuItemId: ci.menuItemId,
        name: ci.menuItem.name,
        quantity: ci.quantity,
      })),
    })),
    activeOrders,
    serviceRequests: serviceRequests.map((req) => {
      const detail = "detail" in req ? (req.detail as ServiceRequestDetail | null) : null;
      return {
        id: req.id,
        type: req.type,
        kind: (detail?.kind as RequestKind | undefined) ?? kindOfType(req.type),
        stage: (detail?.stage as RequestStage | undefined) ?? STAGE_OF_STATUS[req.status],
        mine: !!detail?.guestKey && detail.guestKey === guestKey,
        message: detail && detail.guestKey !== guestKey ? null : req.message,
        status: req.status,
        createdAt: req.createdAt.toISOString(),
      };
    }),
    reviewStats: {
      average: reviewAgg._avg.rating ? Number(reviewAgg._avg.rating.toFixed(1)) : 0,
      count: reviewAgg._count.rating,
    },
    recentReviews: (restaurant.publicReviewsEnabled ? reviews : []).map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      tableNumber: r.table?.number ?? null,
      guestName: r.customer?.name?.split(" ")[0] ?? "Guest",
      createdAt: r.createdAt.toISOString(),
    })),
    gameSessions: gameSessions.map((g) => ({
      id: g.id,
      gameType: g.gameType,
      mode: g.mode,
      status: g.status,
      hostTableId: g.hostTableId,
      hostTableNumber: g.hostTable.number,
      guestTableId: g.guestTableId,
      guestTableNumber: g.guestTable?.number ?? null,
      state: g.state,
      winnerLabel: g.winnerLabel,
      updatedAt: g.updatedAt.toISOString(),
    })),
  };
}

export interface OrderShareInput {
  participantId: string;
  isShared: boolean;
  sharedWith: string[];
}

/** Group carts add who each line is for, and remove the lines in the same transaction. */
export interface GroupLines {
  shares: OrderShareInput[];
  claim: (tx: Prisma.TransactionClient) => Promise<void>;
}

/**
 * Places a table order priced by the server. Sending the same requestId again
 * returns the first order instead of creating another.
 */
export async function placeGuestOrder(
  slug: string,
  qrToken: string,
  input: GuestOrderInput,
  readCookie: CookieReader,
  group?: GroupLines
) {
  const { restaurant, table, session, access, guestKey, cx } = await resolveGuest(slug, qrToken, readCookie);
  const orderId = orderIdFor("qr", table.id, input.requestId ?? randomUUID());
  const cxTables = await cxReady();

  const placedBefore = async (db: Prisma.TransactionClient) => {
    const order = input.requestId
      ? await db.order.findFirst({
          where: { id: orderId, restaurantId: restaurant.id },
          include: { items: { include: { menuItem: { select: { prepTimeMinutes: true } } } } },
        })
      : null;
    if (!order?.guestKey || !order.diningSessionId) return null;
    return {
      tableId: table.id,
      pass: createGuestPass(order.diningSessionId, table.id, order.guestKey),
      order: serializeOrder(order),
      loyaltyPoints: null,
      discountAmount: Number(order.discountAmount),
      redeemedPoints: 0,
      repeated: true,
    };
  };
  const earlier = await placedBefore(prisma);
  if (earlier) return earlier;
  await refuseIfEarlierArrived(restaurant.id, input.unconfirmedIds.map((id) => orderIdFor("qr", table.id, id)));
  await assertReachableForGuests(restaurant.id);
  await assertOpenForGuests(restaurant.id);

  assertGuestAccess(access);
  if (!cx.guestOrderingEnabled) {
    throw new AppError("Ordering from your phone is switched off. Please order with our staff.", 403, "GUEST_ORDERING_DISABLED");
  }
  if (table.status === "RESERVED" && !session) {
    throw new AppError(
      `Table ${table.tableNumber} is reserved. Please ask our staff to seat you.`,
      409,
      "TABLE_UNAVAILABLE"
    );
  }

  const verified = await readGuestIdentity(restaurant.id, readCookie);
  if (input.redeemReward && !verified?.customerId) {
    throw new AppError("Confirm who you are first to use your points.", 403, "EMAIL_NOT_VERIFIED");
  }
  const guestEmail = verified?.email ?? (input.guestEmail || null);

  const result = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${orderId}))`;
      const repeated = await placedBefore(tx);
      if (repeated) return repeated;
      await group?.claim(tx);

      const customerProven = verified?.customerId ?? null;
      const priced = await priceCart(tx, restaurant.id, customerProven, input.voucherIds, input.items);
      const lines = priced.lines.map((line) => ({ id: randomUUID(), ...line }));
      const subtotal = sumMoney(lines.map((line) => lineTotal(line.unitPrice, line.quantity)));

      const usesLedger = await loyaltyReadyIn(tx);
      const checkout = await priceBenefits(tx, {
        restaurantId: restaurant.id, timezone: restaurant.timezone, channel: "DINE_IN", customerId: customerProven, lines, deliveryFee: 0, choice: input,
      }, { lock: true });
      assertChosen(checkout, input.expectedDiscount);
      let discountAmount = checkout.discount;
      let redeemedPoints = checkout.pointsUsed;
      const earnedNow = usesLedger ? 0 : 10;
      if (input.redeemReward && !usesLedger) {
        discountAmount = roundMoney((subtotal * LOYALTY_DISCOUNT_PERCENT) / 100);
        redeemedPoints = LOYALTY_REWARD_THRESHOLD;
        // Conditional decrement: two orders at once cannot spend the same points.
        const spent = await tx.customer.updateMany({
          where: { id: verified!.customerId!, restaurantId: restaurant.id, loyaltyPoints: { gte: redeemedPoints } },
          data: { loyaltyPoints: { decrement: redeemedPoints } },
        });
        if (spent.count === 0) {
          throw new AppError(`You need at least ${redeemedPoints} loyalty points to redeem a reward.`, 409, "INSUFFICIENT_LOYALTY_POINTS");
        }
      }
      const { taxAmount, serviceCharge, totalAmount } = billTotals(
        subtotal, discountAmount, Number(restaurant.taxRate), Number(restaurant.serviceChargeRate)
      );

      // Typed contact details never change an existing customer's record.
      const customer = verified?.customerId
        ? await tx.customer.update({
            where: { id: verified.customerId },
            data: { loyaltyPoints: { increment: earnedNow }, totalVisits: { increment: 1 }, ...(input.guestName && !verified.name ? { name: input.guestName } : {}) },
          })
        : guestEmail
        ? await tx.customer.upsert({
            where: { restaurantId_email: { restaurantId: restaurant.id, email: guestEmail } },
            update: { loyaltyPoints: { increment: earnedNow }, totalVisits: { increment: 1 } },
            create: { restaurantId: restaurant.id, email: guestEmail, name: input.guestName || null, loyaltyPoints: earnedNow, totalVisits: 1 },
          })
        : null;
      const customerId = customer?.id ?? (await linkCustomer(tx, restaurant.id, { name: input.guestName, phone: input.guestPhone }));

      const visit = await ensureSession(tx, {
        restaurantId: restaurant.id,
        tableId: table.id,
        mode: restaurant.tableAccessMode,
      });
      // The visit may have closed while this order was being priced.
      if (access === "MEMBER" && visit.id !== session!.id) assertGuestAccess("ENDED");
      const pass = createGuestPass(visit.id, table.id, guestKey);

      const orderNumber = await issueOrderNumber(tx, restaurant.id, orderId);
      const order = await tx.order.create({
        data: {
          id: orderId,
          diningSessionId: visit.id,
          guestKey: pass.guestKey,
          restaurantId: restaurant.id,
          tableId: table.id,
          customerId,
          orderNumber,
          guestName: input.guestName || null,
          guestEmail,
          status: "PENDING_APPROVAL",
          subtotal,
          discountAmount,
          taxAmount,
          serviceCharge,
          totalAmount,
          notes: input.notes || null,
          items: { create: lines },
        },
        include: { items: { include: { menuItem: { select: { prepTimeMinutes: true } } } } },
      });

      if (cxTables) {
        const me = await tx.guestParticipant.findFirst({ where: { sessionId: visit.id, guestKey: pass.guestKey, status: "ACTIVE" }, select: { id: true } });
        const own = me ? [{ participantId: me.id, isShared: false, sharedWith: [] }] : [];
        // Free dishes from a reward follow the cart's own lines and belong to whoever used the reward.
        const shares = group ? [...group.shares, ...Array(priced.added).fill(own).flat()] : lines.flatMap(() => own);
        await tx.orderItemShare.createMany({
          data: shares.map((share, i) => ({ restaurantId: restaurant.id, orderId: order.id, orderItemId: lines[i].id, ...share })),
        });
      }

      if (usesLedger) await holdBenefits(tx, order, customerProven, checkout);
      else if (customerId) {
        const entry = { restaurantId: restaurant.id, customerId, orderId: order.id };
        await tx.loyaltyTransaction.createMany({
          data: [
            ...(redeemedPoints
              ? [{ ...entry, pointsDelta: -redeemedPoints, reason: `Redeemed ${redeemedPoints} pts for ${LOYALTY_DISCOUNT_PERCENT}% off on ${orderNumber}` }]
              : []),
            { ...entry, pointsDelta: 10, reason: `Earned 10 pts for order ${orderNumber}` },
          ],
        });
      }

      return {
        tableId: table.id,
        pass,
        order: serializeOrder(order),
        // A balance is personal, so only a proven owner of the email sees it.
        loyaltyPoints: verified?.customerId && customer ? customer.loyaltyPoints - (usesLedger ? redeemedPoints : 0) : null,
        discountAmount,
        redeemedPoints,
        repeated: false,
      };
    },
    { timeout: 15000, maxWait: 10000 }
  );
  if (result.repeated) return result;

  const visitId = readGuestPass(result.pass.value, table.id)!.sessionId;
  await recognize(
    restaurant.id,
    {
      contextType: "GUEST", contextId: guestContextId(visitId, result.pass.guestKey), sessionId: visitId,
      channel: group ? "GROUP" : "QR_TABLE", label: input.guestName || null,
    },
    verified ? provenIdentity(verified) : { email: input.guestEmail, phone: input.guestPhone }
  );

  if (restaurant.alertNewOrder) {
    inBackground("GUEST_ALERT", () => sendWhatsAppAlert(
      restaurant.id,
      `🔔 New Order at ${restaurant.name}\nTable: ${table.tableNumber}\nOrder: ${result.order.orderNumber}\nTotal: ${restaurant.currency} ${result.order.totalAmount.toFixed(2)}\nStatus: Waiting Staff Approval`,
      restaurant.whatsappAlertPhone || undefined
    ));
  }

  return result;
}

/**
 * Records a guest assistance request (Waiter Call, Water, Bill, Cutlery, Other)
 * for the table associated with the QR token.
 */
export async function createGuestServiceRequest(
  slug: string,
  qrToken: string,
  input: GuestServiceRequestInput,
  readCookie: CookieReader
) {
  const { restaurant, table, session, access, guestKey, cx } = await resolveGuest(slug, qrToken, readCookie);
  // Guests without a code or an active table can still call for help.
  if (access === "ENDED") assertGuestAccess(access);
  const kind = input.kind ?? kindOfType(input.type ?? "OTHER");
  if (!cx.waiterRequestsEnabled || !cx.requestKinds.includes(kind)) {
    throw new AppError("This request is switched off. Please speak to a member of staff.", 403, "REQUEST_DISABLED");
  }
  const { label, type } = REQUEST_KIND_META[kind];
  const message = input.message || (type === "OTHER" ? label : null);
  const cxTables = await cxReady();

  const request = await prisma.$transaction(async (tx) => {
    // One table at a time, so a double tap cannot create two requests.
    await lockTable(tx, table.id);
    const same: Prisma.ServiceRequestWhereInput = {
      restaurantId: restaurant.id, tableId: table.id, type, status: { not: "RESOLVED" },
      ...(cxTables && type === "OTHER" ? { detail: { kind } } : {}),
    };
    const open = await tx.serviceRequest.findFirst({ where: { ...same, ...REAL_REQUEST } });
    if (open && (type !== "OTHER" || (cxTables && kind !== "OTHER"))) return { ...open, repeated: true };
    const created = await tx.serviceRequest.create({
      data: {
        restaurantId: restaurant.id, tableId: table.id, type, message, status: "OPEN",
        ...(cxTables ? { detail: { create: { restaurantId: restaurant.id, tableId: table.id, sessionId: session?.id ?? null, guestKey: guestKey ?? null, kind } } } : {}),
      },
    });
    return { ...created, repeated: false };
  });

  if (restaurant.alertWaiterCall && !request.repeated) {
    inBackground("GUEST_ALERT", () => sendWhatsAppAlert(
      restaurant.id,
      `🚨 ${label} at ${restaurant.name}\nTable: ${table.tableNumber}${
        input.message ? `\nNote: ${input.message}` : ""
      }`,
      restaurant.whatsappAlertPhone || undefined
    ));
  }

  return {
    id: request.id,
    type: request.type,
    kind,
    message: request.message,
    status: request.status,
    repeated: request.repeated,
    createdAt: request.createdAt.toISOString(),
  };
}

/**
 * Submits a detailed multi-category guest review & feedback entry,
 * awarding +5 loyalty points when a guest email is provided.
 */
export async function submitGuestReview(
  slug: string,
  qrToken: string,
  input: GuestReviewInput,
  readCookie: CookieReader
) {
  const { restaurant, table, cx, guestKey, ownSessionIds } = await resolveGuest(slug, qrToken, readCookie);
  if (!cx.feedbackEnabled) throw new AppError("Feedback is switched off.", 403, "FEEDBACK_DISABLED");
  if (!guestKey || !ownSessionIds.length) throw new AppError("Order at this table first, then tell us how it was.", 403, "NOT_A_GUEST");
  const verified = await readGuestIdentity(restaurant.id, readCookie);

  if (input.orderId) {
    const ownOrder = await prisma.order.count({
      where: { id: input.orderId, restaurantId: restaurant.id, diningSessionId: { in: ownSessionIds }, guestKey },
    });
    if (!ownOrder) throw new NotFoundError("Order not found for this table.");
  }
  const cxTables = await cxReady();

  const summaryParts: string[] = [];
  if (input.foodRating) summaryParts.push(`Food: ${input.foodRating}/5`);
  if (input.serviceRating) summaryParts.push(`Service: ${input.serviceRating}/5`);
  if (input.ambienceRating) summaryParts.push(`Ambience: ${input.ambienceRating}/5`);
  if (input.valueRating) summaryParts.push(`Value: ${input.valueRating}/5`);
  if (input.tags.length > 0) summaryParts.push(`Tags: ${input.tags.join(", ")}`);
  if (input.wouldRecommend !== undefined) summaryParts.push(`Would Recommend: ${input.wouldRecommend ? "Yes" : "No"}`);

  const structuredComment = [
    input.comment?.trim(),
    summaryParts.length > 0 ? `[${summaryParts.join(" · ")}]` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const comment = structuredComment || null;
  const reviewId = input.requestId ? `rev-${createHash("sha256").update(`${guestKey}:${input.requestId}`).digest("hex").slice(0, 24)}` : randomUUID();

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`review:${input.orderId ?? reviewId}`}))`;
    const shown = (review: { id: string; rating: number; comment: string | null; createdAt: Date }, updated: boolean, loyaltyPoints: number | null = null) => ({
      review: {
        id: review.id, rating: review.rating, comment: review.comment, tableNumber: table.tableNumber,
        guestName: input.guestName || "Guest", createdAt: review.createdAt.toISOString(),
      },
      loyaltyPoints,
      updated,
    });

    const earlier = await tx.review.findFirst({
      where: { restaurantId: restaurant.id, OR: [{ id: reviewId }, ...(input.orderId ? [{ orderId: input.orderId }] : [])] },
    });
    if (earlier) {
      // Sending a review for the same order again edits it. Points are given once.
      const changed = await tx.review.update({ where: { id: earlier.id }, data: { rating: input.rating, comment } });
      if (cxTables) await reviewEdited(tx, changed);
      return shown(changed, true);
    }

    const customerId = verified?.customerId ?? null;
    const review = await tx.review.create({
      data: { id: reviewId, restaurantId: restaurant.id, tableId: table.id, orderId: input.orderId ?? null, customerId, rating: input.rating, comment },
    });
    if (cxTables) await queueScreening(tx, review, { guestKey, sessionId: ownSessionIds[0], guestName: input.guestName || null });
    if (!customerId) return shown(review, false);

    if (await loyaltyReadyIn(tx)) {
      if (input.guestName && !verified?.name) await tx.customer.update({ where: { id: customerId }, data: { name: input.guestName } });
      const program = await readProgram(tx, restaurant.id);
      const member = await tx.membership.findUnique({ where: { customerId }, select: { status: true } });
      if (!program.enabled || !program.earn.reviewPoints || member?.status === "SUSPENDED") return shown(review, false);
      // The same thanks for every opinion, whatever the rating, and once per order or visit.
      const thanks = await post(tx, {
        restaurantId: restaurant.id, customerId, type: "CAMPAIGN_BONUS", points: program.earn.reviewPoints, key: `review:${input.orderId ?? ownSessionIds[0]}:${customerId}`,
        reason: "Thank you for your feedback", source: { type: "REVIEW", id: review.id }, expiresAt: expiryFor(program),
      });
      return shown(review, false, thanks?.balance ?? null);
    }
    const customer = await tx.customer.update({
      where: { id: customerId },
      data: { loyaltyPoints: { increment: 5 }, ...(input.guestName && !verified?.name ? { name: input.guestName } : {}) },
    });
    await tx.loyaltyTransaction.create({
      data: { restaurantId: restaurant.id, customerId, orderId: input.orderId ?? null, pointsDelta: 5, reason: "Earned 5 pts for submitting table feedback" },
    });
    return shown(review, false, customer.loyaltyPoints);
  }, { timeout: 15_000, maxWait: 10_000 });
}

const TTT_WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkTicTacToeWinner(board: Array<string | null>): "X" | "O" | "DRAW" | null {
  for (const [a, b, c] of TTT_WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a] as "X" | "O";
    }
  }
  if (board.every((cell) => cell !== null)) {
    return "DRAW";
  }
  return null;
}

/** Games belong to the people seated at the table, not to everyone who has seen its QR code. */
async function resolvePlayer(slug: string, qrToken: string, readCookie: CookieReader) {
  const found = await resolveGuest(slug, qrToken, readCookie);
  if (found.access !== "MEMBER") throw new AppError("Join this table to play.", 403, "JOIN_FIRST");
  return found;
}

/**
 * Starts a new Same-Table or Cross-Table interactive game session.
 */
export async function createGuestGameSession(
  slug: string,
  qrToken: string,
  input: GuestGameCreateInput,
  readCookie: CookieReader
) {
  const { restaurant, table, cx } = await resolvePlayer(slug, qrToken, readCookie);
  if (!cx.gamesEnabled) throw new AppError("Games are switched off.", 403, "GAMES_DISABLED");

  const initialState: Prisma.InputJsonValue =
    input.gameType === "TIC_TAC_TOE"
      ? { board: Array(9).fill(null), turn: "X" }
      : input.gameType === "TRIVIA"
      ? { score: 0, answered: 0 }
      : { score: 0, solved: 0 };

  const session = await prisma.gameSession.create({
    data: {
      restaurantId: restaurant.id,
      gameType: input.gameType,
      mode: input.mode,
      hostTableId: table.id,
      status: input.mode === "CROSS_TABLE" ? "WAITING" : "ACTIVE",
      state: initialState,
    },
    include: {
      hostTable: { select: { id: true, number: true } },
      guestTable: { select: { id: true, number: true } },
    },
  });

  return {
    id: session.id,
    gameType: session.gameType,
    mode: session.mode,
    status: session.status,
    hostTableId: session.hostTableId,
    hostTableNumber: session.hostTable.number,
    guestTableId: session.guestTableId,
    guestTableNumber: session.guestTable?.number ?? null,
    state: session.state,
    winnerLabel: session.winnerLabel,
    updatedAt: session.updatedAt.toISOString(),
  };
}

/**
 * Updates an active game session: joining a cross-table match, making a Tic-Tac-Toe move,
 * or finishing a Trivia / Word Duel round.
 */
export async function updateGuestGameSession(
  slug: string,
  qrToken: string,
  gameId: string,
  input: GuestGameActionInput,
  readCookie: CookieReader
) {
  const { restaurant, table } = await resolvePlayer(slug, qrToken, readCookie);

  const existing = await prisma.gameSession.findFirst({
    where: { id: gameId, restaurantId: restaurant.id },
    include: {
      hostTable: { select: { id: true, number: true } },
      guestTable: { select: { id: true, number: true } },
    },
  });

  if (!existing) {
    throw new NotFoundError("Game session not found.");
  }

  const isPlayer = [existing.hostTableId, existing.guestTableId].includes(table.id);
  if (input.action !== "JOIN" && !isPlayer) {
    throw new AppError("This game belongs to another table.", 403, "NOT_A_PLAYER");
  }

  let nextStatus = existing.status;
  let nextGuestTableId = existing.guestTableId;
  let nextState = (existing.state as Record<string, unknown>) ?? {};
  let nextWinnerLabel = existing.winnerLabel;

  if (input.action === "JOIN") {
    if (existing.mode !== "CROSS_TABLE" || existing.status !== "WAITING") {
      throw new AppError("This game is no longer waiting for a challenger.", 400, "GAME_UNAVAILABLE");
    }
    if (existing.hostTableId === table.id) {
      throw new AppError("Another table must join a cross-table match.", 400, "SAME_TABLE_JOIN");
    }
    nextGuestTableId = table.id;
    nextStatus = "ACTIVE";
  } else if (input.action === "MOVE" && existing.gameType === "TIC_TAC_TOE") {
    if (existing.status !== "ACTIVE") {
      throw new AppError("Game is not currently active.", 400, "GAME_NOT_ACTIVE");
    }
    const board = Array.isArray(nextState.board)
      ? [...(nextState.board as Array<string | null>)]
      : Array(9).fill(null);
    const turn = nextState.turn === "O" ? "O" : "X";

    if (existing.mode === "CROSS_TABLE") {
      const expectedTableId = turn === "X" ? existing.hostTableId : existing.guestTableId;
      if (expectedTableId !== table.id) {
        throw new AppError("Wait for the other table to make their move.", 400, "NOT_YOUR_TURN");
      }
    }

    const idx = input.cellIndex ?? -1;
    if (idx < 0 || idx > 8 || board[idx] !== null) {
      throw new AppError("Invalid board move.", 400, "INVALID_MOVE");
    }

    board[idx] = turn;
    const outcome = checkTicTacToeWinner(board);
    nextState = { board, turn: turn === "X" ? "O" : "X" };

    if (outcome) {
      nextStatus = "FINISHED";
      if (outcome === "DRAW") {
        nextWinnerLabel = "Draw Match";
      } else if (existing.mode === "CROSS_TABLE") {
        nextWinnerLabel =
          outcome === "X"
            ? `Table ${existing.hostTable.number} Wins!`
            : `Table ${existing.guestTable?.number ?? "Guest"} Wins!`;
      } else {
        nextWinnerLabel = `Player ${outcome} Wins!`;
      }
    }
  } else if (input.action === "FINISH") {
    nextStatus = "FINISHED";
    if (input.state) {
      nextState = input.state;
    }
    nextWinnerLabel = input.winnerLabel ?? "Completed";
  }

  // A move made on an outdated board is refused instead of overwriting the other player's.
  const { count } = await prisma.gameSession.updateMany({
    where: { id: existing.id, updatedAt: existing.updatedAt },
    data: {
      status: nextStatus,
      guestTableId: nextGuestTableId,
      state: nextState as Prisma.InputJsonValue,
      winnerLabel: nextWinnerLabel,
    },
  });
  if (!count) throw new ConflictError("The game just changed. Try again.");
  const updated = await prisma.gameSession.findUniqueOrThrow({
    where: { id: existing.id },
    include: { hostTable: { select: { id: true, number: true } }, guestTable: { select: { id: true, number: true } } },
  });

  return {
    id: updated.id,
    gameType: updated.gameType,
    mode: updated.mode,
    status: updated.status,
    hostTableId: updated.hostTableId,
    hostTableNumber: updated.hostTable.number,
    guestTableId: updated.guestTableId,
    guestTableNumber: updated.guestTable?.number ?? null,
    state: updated.state,
    winnerLabel: updated.winnerLabel,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

/** Points and history, only for the browser that proved it owns the email. */
export async function getGuestLoyaltyStatus(slug: string, qrToken: string, readCookie: CookieReader) {
  const { restaurant } = await resolveActiveTableByToken(slug, qrToken);
  const verified = await readGuestIdentity(restaurant.id, readCookie);
  if (!verified?.customerId) throw new AppError("Confirm who you are to see your points.", 403, "EMAIL_NOT_VERIFIED");
  const email = verified.email ?? verified.contact;

  const customer = await prisma.customer.findUnique({
    where: { id: verified.customerId },
    include: {
      loyaltyTransactions: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  });

  if (!customer) {
    return {
      found: false,
      email,
      name: null,
      loyaltyPoints: 0,
      totalVisits: 0,
      rewardThreshold: LOYALTY_REWARD_THRESHOLD,
      rewardDiscountPercent: LOYALTY_DISCOUNT_PERCENT,
      canRedeem: false,
      transactions: [],
    };
  }

  return {
    found: true,
    email: customer.email ?? email,
    name: customer.name,
    loyaltyPoints: customer.loyaltyPoints,
    totalVisits: customer.totalVisits,
    rewardThreshold: LOYALTY_REWARD_THRESHOLD,
    rewardDiscountPercent: LOYALTY_DISCOUNT_PERCENT,
    canRedeem: customer.loyaltyPoints >= LOYALTY_REWARD_THRESHOLD,
    transactions: customer.loyaltyTransactions.map((tx) => ({
      id: tx.id,
      pointsDelta: tx.pointsDelta,
      reason: tx.reason,
      createdAt: tx.createdAt.toISOString(),
    })),
  };
}

/**
 * A guest reporting a full or split payment. No money is verified here, so it stays
 * PENDING until staff confirm it on the Payments page.
 */
export async function submitGuestPayment(
  slug: string,
  qrToken: string,
  input: GuestPaymentInput,
  readCookie: CookieReader
) {
  const { restaurant, table, session, access, guestKey } = await resolveGuest(slug, qrToken, readCookie);
  if (session && access !== "MEMBER") assertGuestAccess(access === "JOIN" ? "ENDED" : access);

  const order = await prisma.order.findFirst({
    where: {
      id: input.orderId,
      restaurantId: restaurant.id,
      ...(session ? { diningSessionId: session.id } : { tableId: table.id }),
    },
  });

  const isAnotherGuests = order?.guestKey && order.guestKey !== guestKey;
  if (!order || (isAnotherGuests && !restaurant.sharedTableOrders)) {
    throw new NotFoundError("Order not found for this table.");
  }

  if (order.status === "CANCELLED" || order.status === "COMPLETED") {
    throw new AppError("This order is already settled or cancelled.", 400, "ORDER_SETTLED");
  }

  assertAcceptedMethod(restaurant.acceptedPaymentMethods, input.method);
  const tipAmount = Number(input.tipAmount.toFixed(2));
  const payerEmail = (input.payerEmail ?? order.guestEmail) || null;

  return prisma.$transaction(
    async (tx) => {
      // Row lock: two simultaneous requests cannot both claim the same balance.
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;
      const claimed = await tx.payment.aggregate({
        where: { orderId: order.id, status: { in: ["SUCCEEDED", "PENDING"] } },
        _sum: { amount: true },
      });
      const remaining = balanceDue(Number(order.totalAmount), Number(claimed._sum.amount ?? 0));
      if (remaining === 0) {
        throw new AppError("This bill is already paid or waiting for staff confirmation.", 400, "ALREADY_PAID");
      }
      const amount = Number(Math.min(input.amount, remaining).toFixed(2));

      const payment = await tx.payment.create({
        data: {
          restaurantId: restaurant.id,
          orderId: order.id,
          amount,
          tipAmount,
          totalPaid: Number((amount + tipAmount).toFixed(2)),
          method: input.method,
          provider: "GUEST_SELF_PAY",
          status: "PENDING",
          splitLabel: input.splitLabel || null,
          payerEmail,
        },
      });

      return {
        paymentId: payment.id,
        status: "PENDING" as const,
        orderNumber: order.orderNumber,
        amount,
        tipAmount,
        totalPaid: Number(payment.totalPaid),
        method: input.method,
        splitLabel: input.splitLabel || null,
        // The order may belong to someone else at the table, so only an address typed here is repeated.
        payerEmail: input.payerEmail || null,
        isFullyPaid: false,
        remainingAmount: balanceDue(remaining, amount),
        paidAt: payment.createdAt.toISOString(),
      };
    },
    { timeout: 15000, maxWait: 10000 }
  );
}

/** A guest changing their mind. Only the browser that asked can cancel. */
export async function cancelGuestServiceRequest(slug: string, qrToken: string, requestId: string, readCookie: CookieReader) {
  await requireCx();
  const { restaurant, table, access, guestKey } = await resolveGuest(slug, qrToken, readCookie);
  assertGuestAccess(access);
  await prisma.$transaction(async (tx) => {
    await lockTable(tx, table.id);
    const detail = guestKey
      ? await tx.serviceRequestDetail.findFirst({ where: { serviceRequestId: requestId, restaurantId: restaurant.id, guestKey } })
      : null;
    if (!detail) throw new NotFoundError("That request was not found.");
    if (!canMoveRequest(detail.stage as RequestStage, "CANCELLED")) throw new ConflictError("That request is already finished.");
    await tx.serviceRequestDetail.update({ where: { serviceRequestId: requestId }, data: { stage: "CANCELLED", cancelledAt: new Date() } });
    await tx.serviceRequest.update({ where: { id: requestId }, data: { status: "RESOLVED", resolvedAt: new Date() } });
  });
}
