import { Prisma, type OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sendWhatsAppAlert } from "@/lib/whatsapp";
import { AppError, NotFoundError } from "@/lib/errors";
import { createGuestPass, guestAccessState, guestCookieName, readGuestPass } from "@/lib/guest-access";
import { balanceDue } from "@/lib/settlement";
import { ensureSession } from "@/services/dining-session.service";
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
    table: {
      id: table.id,
      tableNumber: table.number,
      label: table.name,
      capacity: table.capacity,
      status: table.status,
    },
    session: table.activeSession,
  };
}

/** Reads a request cookie by name, from a route or a server component. */
export type CookieReader = (name: string) => string | undefined;

/** The scanning browser's relationship to whoever is seated at the table now. */
async function resolveGuest(slug: string, qrToken: string, readCookie: CookieReader) {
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

  const removed =
    pass && session
      ? await prisma.diningSession.count({
          where: { id: session.id, revokedGuestKeys: { has: pass.guestKey } },
        })
      : 0;
  const access = removed
    ? "ENDED"
    : guestAccessState({
        mode: restaurant.tableAccessMode,
        sessionId: session?.id ?? null,
        passSessionIds,
      });
  return { ...found, access, guestKey: pass?.guestKey };
}

const ACCESS_ERRORS = {
  CODE: ["Enter the table code from our staff to order.", "TABLE_CODE_REQUIRED"],
  STAFF: ["Please ask our staff to start your table before ordering.", "TABLE_NOT_ACTIVATED"],
  ENDED: [
    "Your dining session has ended. Please scan the table QR code again or contact a staff member for assistance.",
    "VISIT_ENDED",
  ],
} as const;

function assertGuestAccess(access: string) {
  const error = ACCESS_ERRORS[access as keyof typeof ACCESS_ERRORS];
  if (error) throw new AppError(error[0], 403, error[1]);
}

/** Joins the current visit, returning the pass to store in the guest's browser. */
export async function joinGuestVisit(slug: string, qrToken: string, code: string | undefined) {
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
  return { tableId: table.id, pass: createGuestPass(session.id, table.id) };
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

  const maxItemPrep = Math.max(
    10,
    ...order.items.map((item) => item.menuItem?.prepTimeMinutes ?? 15)
  );
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const qtyBuffer = Math.min(10, Math.max(0, totalQty - 2) * 2);
  const approvalBuffer = order.status === "PENDING_APPROVAL" ? 3 : 0;
  const estimatedPrepMinutes = maxItemPrep + qtyBuffer + approvalBuffer;
  const anchorTime = (order.approvedAt ?? order.createdAt).getTime();
  const estimatedReadyAt = new Date(
    anchorTime + estimatedPrepMinutes * 60_000
  ).toISOString();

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

export async function getGuestTableExperience(
  slug: string,
  qrToken: string,
  readCookie: CookieReader
) {
  const { restaurant, table, session, access, guestKey } = await resolveGuest(slug, qrToken, readCookie);
  // Only members of the current visit see its orders and requests.
  const visitId = access === "MEMBER" ? session!.id : null;
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const availableItem = { restaurantId: restaurant.id, isAvailable: true };
  const visitOrders = { restaurantId: restaurant.id, diningSessionId: visitId ?? "" };
  // Unless sharing is switched on, a guest sees their own orders and those staff entered.
  const openOrder = {
    ...visitOrders,
    ...(restaurant.sharedTableOrders ? {} : { OR: [{ guestKey: guestKey ?? "" }, { guestKey: null }] }),
    status: { notIn: ["COMPLETED", "CANCELLED"] as OrderStatus[] },
  };

  const [
    categories,
    items,
    variants,
    modifiers,
    combos,
    openOrders,
    orderItems,
    orderPayments,
    serviceRequests,
    reviews,
    reviewAgg,
    gameSessions,
    todayOrderItemGroups,
  ] = await Promise.all([
      prisma.menuCategory.findMany({
        where: { restaurantId: restaurant.id, isActive: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          name: true,
          description: true,
        },
      }),
      prisma.menuItem.findMany({
        where: availableItem,
        orderBy: [{ isFeatured: "desc" }, { sortOrder: "asc" }, { name: "asc" }],
        include: {
          category: { select: { id: true, name: true } },
        },
      }),
      prisma.menuItemVariant.findMany({
        where: { menuItem: availableItem },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.menuItemModifier.findMany({
        where: { menuItem: availableItem },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.comboDeal.findMany({
        where: { restaurantId: restaurant.id, isActive: true },
        orderBy: { createdAt: "desc" },
        include: {
          items: {
            include: {
              menuItem: { select: { id: true, name: true } },
            },
          },
        },
      }),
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
          tableId: visitId || access === "OPEN" ? table.id : "",
          status: { in: ["OPEN", "ACKNOWLEDGED"] },
        },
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
            { hostTableId: table.id },
            { guestTableId: table.id },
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
      prisma.orderItem.groupBy({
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
      }),
    ]);

  const variantsByItem = groupBy(variants, (v) => v.menuItemId);
  const modifiersByItem = groupBy(modifiers, (m) => m.menuItemId);
  const itemsByOrder = groupBy(orderItems, (item) => item.orderId);
  const paymentsByOrder = groupBy(orderPayments, (payment) => payment.orderId);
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
      ...(mine ? {} : { guestEmail: null }),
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
    },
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
      allergens: item.allergens,
      spiceLevel: item.spiceLevel,
      prepTimeMinutes: item.prepTimeMinutes,
      isVegetarian: item.isVegetarian,
      isVegan: item.isVegan,
      isGlutenFree: item.isGlutenFree,
      isFeatured: item.isFeatured,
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
      items: combo.items.map((ci) => ({
        menuItemId: ci.menuItemId,
        name: ci.menuItem.name,
        quantity: ci.quantity,
      })),
    })),
    activeOrders,
    serviceRequests: serviceRequests.map((req) => ({
      id: req.id,
      type: req.type,
      message: req.message,
      status: req.status,
      createdAt: req.createdAt.toISOString(),
    })),
    reviewStats: {
      average: reviewAgg._avg.rating ? Number(reviewAgg._avg.rating.toFixed(1)) : 0,
      count: reviewAgg._count.rating,
    },
    recentReviews: reviews.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      tableNumber: r.table?.number ?? null,
      guestName: r.customer?.name ?? "Verified Guest",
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

/**
 * Places a customer table order with server-computed pricing, tax/service charges,
 * optional loyalty points credit, and PENDING_APPROVAL status for staff confirmation.
 */
export async function placeGuestOrder(
  slug: string,
  qrToken: string,
  input: GuestOrderInput,
  readCookie: CookieReader
) {
  const { restaurant, table, session, access, guestKey } = await resolveGuest(slug, qrToken, readCookie);
  assertGuestAccess(access);

  if (table.status === "RESERVED" && !session) {
    throw new AppError(
      `Table ${table.tableNumber} is reserved. Please ask our staff to seat you.`,
      409,
      "TABLE_UNAVAILABLE"
    );
  }

  const menuItemIds = input.items
    .map((i) => i.menuItemId)
    .filter((id): id is string => Boolean(id));
  const comboIds = input.items
    .map((i) => i.comboDealId)
    .filter((id): id is string => Boolean(id));

  const [dbItems, dbCombos] = await Promise.all([
    menuItemIds.length > 0
      ? prisma.menuItem.findMany({
          where: {
            restaurantId: restaurant.id,
            id: { in: menuItemIds },
            isAvailable: true,
          },
          include: {
            variants: true,
            modifiers: true,
          },
        })
      : Promise.resolve([]),
    comboIds.length > 0
      ? prisma.comboDeal.findMany({
          where: {
            restaurantId: restaurant.id,
            id: { in: comboIds },
            isActive: true,
          },
        })
      : Promise.resolve([]),
  ]);

  const itemMap = new Map(dbItems.map((i) => [i.id, i]));
  const comboMap = new Map(dbCombos.map((c) => [c.id, c]));

  const orderItemsData: Prisma.OrderItemCreateWithoutOrderInput[] = [];
  let subtotal = 0;

  for (const requested of input.items) {
    if (requested.menuItemId) {
      const menuItem = itemMap.get(requested.menuItemId);
      if (!menuItem) {
        throw new AppError(
          "One or more selected dishes are unavailable.",
          400,
          "ITEM_UNAVAILABLE"
        );
      }

      let unitPrice = Number(menuItem.basePrice);
      let selectedVariant: Prisma.InputJsonValue | undefined;

      if (requested.variantId) {
        const variant = menuItem.variants.find((v) => v.id === requested.variantId);
        if (variant) {
          unitPrice += Number(variant.priceDelta);
          selectedVariant = {
            id: variant.id,
            name: variant.name,
            priceDelta: Number(variant.priceDelta),
          };
        }
      }

      const selectedModifiersList: Array<{
        id: string;
        groupName: string;
        name: string;
        priceDelta: number;
      }> = [];

      for (const modId of requested.modifierIds) {
        const mod = menuItem.modifiers.find((m) => m.id === modId);
        if (mod) {
          unitPrice += Number(mod.priceDelta);
          selectedModifiersList.push({
            id: mod.id,
            groupName: mod.groupName,
            name: mod.name,
            priceDelta: Number(mod.priceDelta),
          });
        }
      }

      subtotal += unitPrice * requested.quantity;
      orderItemsData.push({
        menuItem: { connect: { id: menuItem.id } },
        ...(menuItem.kitchenStationId
          ? { kitchenStation: { connect: { id: menuItem.kitchenStationId } } }
          : {}),
        nameSnapshot: menuItem.name,
        unitPrice: Number(unitPrice.toFixed(2)),
        quantity: requested.quantity,
        ...(selectedVariant ? { selectedVariant } : {}),
        ...(selectedModifiersList.length > 0
          ? { selectedModifiers: selectedModifiersList }
          : {}),
        notes: requested.notes || null,
        status: "PENDING",
      });
    } else if (requested.comboDealId) {
      const combo = comboMap.get(requested.comboDealId);
      if (!combo) {
        throw new AppError(
          "One or more selected combo deals are unavailable.",
          400,
          "COMBO_UNAVAILABLE"
        );
      }
      const unitPrice = Number(combo.comboPrice);
      subtotal += unitPrice * requested.quantity;
      orderItemsData.push({
        comboDeal: { connect: { id: combo.id } },
        nameSnapshot: combo.name,
        unitPrice: Number(unitPrice.toFixed(2)),
        quantity: requested.quantity,
        notes: requested.notes || null,
        status: "PENDING",
      });
    }
  }

  const taxRate = Number(restaurant.taxRate);
  const serviceChargeRate = Number(restaurant.serviceChargeRate);
  const orderNumber = `ORD-${Date.now().toString(36).toUpperCase().slice(-6)}`;

  const result = await prisma.$transaction(
    async (tx) => {
      let customerId: string | null = null;
      let loyaltyPoints: number | null = null;
      let discountAmount = 0;
      let redeemedPoints = 0;

      if (input.redeemReward) {
        if (!input.guestEmail) {
          throw new AppError(
            "Enter your loyalty email to redeem 50 points.",
            400,
            "EMAIL_REQUIRED_FOR_REWARD"
          );
        }
        const existingCustomer = await tx.customer.findUnique({
          where: {
            restaurantId_email: {
              restaurantId: restaurant.id,
              email: input.guestEmail,
            },
          },
        });
        if (!existingCustomer || existingCustomer.loyaltyPoints < LOYALTY_REWARD_THRESHOLD) {
          throw new AppError(
            `You need at least ${LOYALTY_REWARD_THRESHOLD} loyalty points to redeem a reward.`,
            400,
            "INSUFFICIENT_LOYALTY_POINTS"
          );
        }
        discountAmount = Number(((subtotal * LOYALTY_DISCOUNT_PERCENT) / 100).toFixed(2));
        redeemedPoints = LOYALTY_REWARD_THRESHOLD;
        // Conditional decrement: two orders at once cannot spend the same points.
        const spent = await tx.customer.updateMany({
          where: { id: existingCustomer.id, loyaltyPoints: { gte: redeemedPoints } },
          data: { loyaltyPoints: { decrement: redeemedPoints } },
        });
        if (spent.count === 0) {
          throw new AppError("Those points were already used.", 409, "INSUFFICIENT_LOYALTY_POINTS");
        }
      }

      const discountedSubtotal = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
      const taxAmount = Number(((discountedSubtotal * taxRate) / 100).toFixed(2));
      const serviceCharge = Number(((discountedSubtotal * serviceChargeRate) / 100).toFixed(2));
      const totalAmount = Number((discountedSubtotal + taxAmount + serviceCharge).toFixed(2));

      if (input.guestEmail) {
        const customer = await tx.customer.upsert({
          where: {
            restaurantId_email: {
              restaurantId: restaurant.id,
              email: input.guestEmail,
            },
          },
          update: {
            ...(input.guestName ? { name: input.guestName } : {}),
            loyaltyPoints: { increment: 10 },
            totalVisits: { increment: 1 },
          },
          create: {
            restaurantId: restaurant.id,
            email: input.guestEmail,
            name: input.guestName || null,
            loyaltyPoints: 10,
            totalVisits: 1,
          },
        });
        customerId = customer.id;
        loyaltyPoints = customer.loyaltyPoints;
      }

      const visit = await ensureSession(tx, {
        restaurantId: restaurant.id,
        tableId: table.id,
        mode: restaurant.tableAccessMode,
      });
      // The visit may have closed while this order was being priced.
      if (access === "MEMBER" && visit.id !== session!.id) assertGuestAccess("ENDED");
      const pass = createGuestPass(visit.id, table.id, guestKey);

      const order = await tx.order.create({
        data: {
          diningSessionId: visit.id,
          guestKey: pass.guestKey,
          restaurantId: restaurant.id,
          tableId: table.id,
          customerId,
          orderNumber,
          guestName: input.guestName || null,
          guestEmail: input.guestEmail || null,
          status: "PENDING_APPROVAL",
          priority: "NORMAL",
          subtotal: Number(subtotal.toFixed(2)),
          discountAmount,
          taxAmount,
          serviceCharge,
          totalAmount,
          notes: input.notes || null,
          items: {
            create: orderItemsData,
          },
        },
        include: {
          items: {
            include: {
              menuItem: { select: { prepTimeMinutes: true } },
            },
          },
        },
      });

      if (customerId) {
        if (redeemedPoints > 0) {
          await tx.loyaltyTransaction.create({
            data: {
              restaurantId: restaurant.id,
              customerId,
              orderId: order.id,
              pointsDelta: -redeemedPoints,
              reason: `Redeemed ${redeemedPoints} pts for ${LOYALTY_DISCOUNT_PERCENT}% off on ${order.orderNumber}`,
            },
          });
        }
        await tx.loyaltyTransaction.create({
          data: {
            restaurantId: restaurant.id,
            customerId,
            orderId: order.id,
            pointsDelta: 10,
            reason: `Earned 10 pts for order ${order.orderNumber}`,
          },
        });
      }

      return {
        tableId: table.id,
        pass,
        order: serializeOrder(order),
        loyaltyPoints,
        discountAmount,
        redeemedPoints,
      };
    },
    { timeout: 15000, maxWait: 10000 }
  );

  if (restaurant.alertNewOrder) {
    void sendWhatsAppAlert(
      `🔔 New Order at ${restaurant.name}\nTable: ${table.tableNumber}\nOrder: ${result.order.orderNumber}\nTotal: ${restaurant.currency} ${result.order.totalAmount.toFixed(2)}\nStatus: Waiting Staff Approval`,
      restaurant.whatsappAlertPhone || undefined
    );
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
  const { restaurant, table, access } = await resolveGuest(slug, qrToken, readCookie);
  // Guests without a code or an active table can still call for help.
  if (access === "ENDED") assertGuestAccess(access);

  const request = await prisma.serviceRequest.create({
    data: {
      restaurantId: restaurant.id,
      tableId: table.id,
      type: input.type,
      message: input.message || null,
      status: "OPEN",
    },
  });

  if (restaurant.alertWaiterCall) {
    void sendWhatsAppAlert(
      `🚨 ${input.type.replaceAll("_", " ")} at ${restaurant.name}\nTable: ${table.tableNumber}${
        input.message ? `\nNote: ${input.message}` : ""
      }`,
      restaurant.whatsappAlertPhone || undefined
    );
  }

  return {
    id: request.id,
    type: request.type,
    message: request.message,
    status: request.status,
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
  input: GuestReviewInput
) {
  const { restaurant, table } = await resolveActiveTableByToken(slug, qrToken);

  if (input.orderId) {
    const ownOrder = await prisma.order.count({
      where: { id: input.orderId, restaurantId: restaurant.id, tableId: table.id },
    });
    const reviewed = await prisma.review.count({ where: { orderId: input.orderId } });
    if (!ownOrder) throw new NotFoundError("Order not found for this table.");
    if (reviewed) throw new AppError("This order already has a review.", 409, "ALREADY_REVIEWED");
  }

  const summaryParts: string[] = [];
  if (input.foodRating) summaryParts.push(`Food: ${input.foodRating}/5`);
  if (input.serviceRating) summaryParts.push(`Service: ${input.serviceRating}/5`);
  if (input.ambienceRating) summaryParts.push(`Ambience: ${input.ambienceRating}/5`);
  if (input.valueRating) summaryParts.push(`Value: ${input.valueRating}/5`);
  if (input.tags.length > 0) summaryParts.push(`Tags: ${input.tags.join(", ")}`);
  summaryParts.push(input.wouldRecommend ? "Would Recommend: Yes" : "Would Recommend: No");

  const structuredComment = [
    input.comment?.trim(),
    summaryParts.length > 0 ? `[${summaryParts.join(" · ")}]` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const result = await prisma.$transaction(
    async (tx) => {
      let customerId: string | null = null;
      let loyaltyPoints: number | null = null;

    if (input.guestEmail) {
      const customer = await tx.customer.upsert({
        where: {
          restaurantId_email: {
            restaurantId: restaurant.id,
            email: input.guestEmail,
          },
        },
        update: {
          ...(input.guestName ? { name: input.guestName } : {}),
          loyaltyPoints: { increment: 5 },
        },
        create: {
          restaurantId: restaurant.id,
          email: input.guestEmail,
          name: input.guestName || null,
          loyaltyPoints: 5,
          totalVisits: 1,
        },
      });
      customerId = customer.id;
      loyaltyPoints = customer.loyaltyPoints;
    }

    const review = await tx.review.create({
      data: {
        restaurantId: restaurant.id,
        tableId: table.id,
        orderId: input.orderId ?? null,
        customerId,
        rating: input.rating,
        comment: structuredComment || null,
      },
    });

    if (customerId) {
      await tx.loyaltyTransaction.create({
        data: {
          restaurantId: restaurant.id,
          customerId,
          orderId: input.orderId ?? null,
          pointsDelta: 5,
          reason: "Earned 5 pts for submitting table feedback",
        },
      });
    }

    return {
      review: {
        id: review.id,
        rating: review.rating,
        comment: review.comment,
        tableNumber: table.tableNumber,
        guestName: input.guestName || "Verified Guest",
        createdAt: review.createdAt.toISOString(),
      },
      loyaltyPoints,
    };
  });

  return result;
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

/**
 * Starts a new Same-Table or Cross-Table interactive game session.
 */
export async function createGuestGameSession(
  slug: string,
  qrToken: string,
  input: GuestGameCreateInput
) {
  const { restaurant, table } = await resolveActiveTableByToken(slug, qrToken);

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
  input: GuestGameActionInput
) {
  const { restaurant, table } = await resolveActiveTableByToken(slug, qrToken);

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

  const updated = await prisma.gameSession.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      guestTableId: nextGuestTableId,
      state: nextState as Prisma.InputJsonValue,
      winnerLabel: nextWinnerLabel,
    },
    include: {
      hostTable: { select: { id: true, number: true } },
      guestTable: { select: { id: true, number: true } },
    },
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

/**
 * Fetches a guest's loyalty points balance, milestone progress (50 pts reward),
 * and recent points transactions by email for the restaurant.
 */
export async function getGuestLoyaltyStatus(
  slug: string,
  qrToken: string,
  email: string
) {
  const { restaurant } = await resolveActiveTableByToken(slug, qrToken);

  const customer = await prisma.customer.findUnique({
    where: {
      restaurantId_email: {
        restaurantId: restaurant.id,
        email,
      },
    },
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
        payerEmail,
        isFullyPaid: false,
        remainingAmount: balanceDue(remaining, amount),
        paidAt: payment.createdAt.toISOString(),
      };
    },
    { timeout: 15000, maxWait: 10000 }
  );
}
